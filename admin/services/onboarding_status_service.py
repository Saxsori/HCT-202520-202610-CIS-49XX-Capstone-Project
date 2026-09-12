from sqlalchemy.orm import Session
from schemas import onboarding_status
from schemas import wallet
import data.models as models
from web3 import Web3
from datetime import datetime
import os
import json


RPC_URL = os.getenv("RPC_URL")
DEPLOYER_PRIVATE_KEY = os.getenv("DEPLOYER_PRIVATE_KEY")

w3 = Web3(Web3.HTTPProvider(RPC_URL))
deployer_account = w3.eth.account.from_key(DEPLOYER_PRIVATE_KEY)
deployment = json.load(open("./contracts/contract-address.json"))
payment_token_abi = json.load(open("./contracts/PaymentToken.json"))["abi"]
payment_token = w3.eth.contract(
    address=deployment["PaymentToken"],
    abi=payment_token_abi,
)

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
		amount = 1000000000000 * 10**18
		tx = payment_token.functions.mint(wallet.address, amount).build_transaction({
            "from": deployer_account.address,
            "nonce": w3.eth.get_transaction_count(deployer_account.address),
            "gas": 200_000,
            "gasPrice": w3.eth.gas_price,
        })
		signed_tx = deployer_account.sign_transaction(tx)
		tx_hash = w3.eth.send_raw_transaction(signed_tx.raw_transaction)
		w3.eth.wait_for_transaction_receipt(tx_hash)
		self.save_onboarding_status(onboarding_status=onboarding_status.OnboardingStatusCreate(
			householdId=wallet.householdId,
			isOnboarded=True,
			onboardingAt=datetime.utcnow().isoformat()
		))
	
	def save_onboarding_status(self, onboarding_status: onboarding_status.OnboardingStatusCreate):
		onboarding_status_model = models.OnboardingStatus(
			household_id=onboarding_status.householdId,
			is_onboarded=onboarding_status.isOnboarded,
			onboarding_at=onboarding_status.onboardingAt
		)
		return self.onboarding_status_repository.save(onboarding_status_model)

	def update_onboarding_status(self, household_id: str, is_onboarded: bool, onboarding_at: str):
		return self.onboarding_status_repository.update(household_id, is_onboarded, onboarding_at)
