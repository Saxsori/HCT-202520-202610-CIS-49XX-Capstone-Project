from sqlalchemy.orm import Session
import schemas.wallet as schemas
import data.models as models
from eth_account import Account
from eth_account.messages import encode_defunct
import logging
from core.config import settings


logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class WalletService:
	def __init__(self, wallet_repository):
		self.wallet_repository = wallet_repository

	def register_wallet(self, wallet):
		if self.wallet_repository.get_by_household_id(wallet.householdId):
			raise ValueError("Household ID already has a connected wallet")
		if self.wallet_repository.get_by_wallet_address(wallet.address):
			raise ValueError("Wallet address already connected")
		message = settings.WALLET_SIGNATURE_MESSAGE + f" for household {wallet.householdId}"
		
		# change msg to hex 
		# message = message.encode('utf-8').hex()
		logger.info(f"Verifying signature for wallet: {wallet.address} and household: {wallet.householdId}")
		logger.info(f"Message to sign: {message}")
		encoded_message = encode_defunct(text=message)
		try:
			recovered_address = Account.recover_message(encoded_message, signature=wallet.signature)
		except Exception as e:
			raise ValueError("Invalid signature") from e
		if recovered_address.lower() != wallet.address.lower():
			raise ValueError("Signature does not match the wallet address")
		# link the wallet to the household
		wallet_model = models.Wallet(
			household_id=wallet.householdId,
			wallet_address=wallet.address,
			signature=wallet.signature
		)
		return self.wallet_repository.save(wallet_model)

	def disconnect_wallet(self, household_id: str):
		return self.wallet_repository.delete_by_household_id(household_id)
	
	def get_wallet_by_household_id(self, household_id: str):
		return self.wallet_repository.get_by_household_id(household_id)
	
	def get_wallet_by_address(self, wallet_address: str):
		return self.wallet_repository.get_by_wallet_address(wallet_address)

