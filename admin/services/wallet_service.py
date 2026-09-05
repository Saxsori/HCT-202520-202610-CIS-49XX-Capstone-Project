from sqlalchemy.orm import Session
import schemas.wallet as schemas
import data.models as models


class WalletService:
	def __init__(self, wallet_repository):
		self.wallet_repository = wallet_repository
	
	def register_wallet(self, wallet):
		if self.wallet_repository.get_by_household_id(wallet.householdId):
			raise ValueError("Household ID already has a connected wallet")
		if self.wallet_repository.get_by_wallet_address(wallet.address):
			raise ValueError("Wallet address already connected")
		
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

