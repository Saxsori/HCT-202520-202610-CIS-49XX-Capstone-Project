from sqlalchemy.orm import Session
from schemas import onboarding_status, wallet
import data.models as models
from web3 import Web3
from web3.exceptions import ContractLogicError, TimeExhausted
from datetime import datetime
import json, logging, threading
from core.config import settings
from fastapi import HTTPException


logger = logging.getLogger(__name__)
w3 = Web3(Web3.HTTPProvider(settings.ETHEREUM_RPC_URL))
deployer_account = w3.eth.account.from_key(settings.DEPLOYER_PRIVATE_KEY)
deployment = json.load(open("./contracts/contract-address.json"))
payment_token_abi = json.load(open("./contracts/PaymentToken.json"))
payment_token = w3.eth.contract(
    address=deployment["PaymentToken"],
    abi=payment_token_abi,
)
_tx_lock = threading.Lock()

ONBOARDING_AMOUNT = 1000 * 10**18


class OnboardingStatusService:
	def __init__(self, onboarding_status_repository):
		self.onboarding_status_repository = onboarding_status_repository

	def get_onboarding_status_by_household_id(self, household_id: str) -> onboarding_status.OnboardingStatusCreate | None:
		return self.onboarding_status_repository.get_by_household_id(household_id)

	def check_onboarding_status(self, household_id: str) -> bool:
		onboarding_status = self.get_onboarding_status_by_household_id(household_id)
		if onboarding_status:
			return onboarding_status.is_onboarded
		return False

	def mint_onboarding_balance(self, wallet: wallet.WalletCreate):
		to = Web3.to_checksum_address(wallet.address)

		def mark_onboarded():
			self.save_onboarding_status(onboarding_status=onboarding_status.OnboardingStatusCreate(
				householdId=wallet.householdId,
				isOnboarded=True,
				onboardingAt=datetime.utcnow().isoformat(),
			))

		# 1. Idempotency: the chain is the source of truth, not the DB flag
		balance = payment_token.functions.balanceOf(to).call()
		if balance > 0:
			logger.info("mint skipped: %s already holds %s", to, balance)
			if not self.check_onboarding_status(wallet.householdId):
				mark_onboarded()
			return

		fn = payment_token.functions.mint(to, ONBOARDING_AMOUNT)
		logger.info("mint: token=%s deployer=%s to=%s", payment_token.address, deployer_account.address, to)

		# 2. Simulate first: surfaces the revert reason (e.g. missing minter role)
		try:
			fn.call({"from": deployer_account.address})
		except ContractLogicError as e:
			logger.error("mint would revert: %s", e)
			raise HTTPException(status_code=502, detail=f"Mint would revert: {e}")

		# 3. Send with one tx at a time, pending nonce and EIP-1559 fees with headroom
		with _tx_lock:
			base_fee = w3.eth.get_block("latest")["baseFeePerGas"]
			priority = w3.to_wei(2, "gwei")
			tx = fn.build_transaction({
				"from": deployer_account.address,
				"nonce": w3.eth.get_transaction_count(deployer_account.address, "pending"),
				"maxFeePerGas": base_fee * 2 + priority,
				"maxPriorityFeePerGas": priority,
				"chainId": w3.eth.chain_id,
				# gas omitted -> estimated automatically
			})
			signed_tx = deployer_account.sign_transaction(tx)
			tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
			logger.info("mint tx sent: %s", tx_hash.hex())

			try:
				receipt = w3.eth.wait_for_transaction_receipt(tx_hash, timeout=180)
			except TimeExhausted:
				# Not marked onboarded: the next connect re-checks the balance,
				# so if this tx lands later, no second mint happens.
				raise HTTPException(status_code=504, detail=f"Mint still pending on-chain: {tx_hash.hex()}")

		logger.info("mint status=%s gasUsed=%s", receipt.status, receipt.gasUsed)
		if receipt.status != 1:
			raise HTTPException(status_code=502, detail=f"Mint reverted: {tx_hash.hex()}")

		# 4. Only now record success
		logger.info("balance after mint: %s", payment_token.functions.balanceOf(to).call())
		mark_onboarded()

	def save_onboarding_status(self, onboarding_status: onboarding_status.OnboardingStatusCreate):
		onboarding_status_model = models.OnboardingStatus(
			household_id=onboarding_status.householdId,
			is_onboarded=onboarding_status.isOnboarded,
			onboarding_at=onboarding_status.onboardingAt
		)
		return self.onboarding_status_repository.save(onboarding_status_model)

	def update_onboarding_status(self, household_id: str, is_onboarded: bool, onboarding_at: str):
		return self.onboarding_status_repository.update(household_id, is_onboarded, onboarding_at)
