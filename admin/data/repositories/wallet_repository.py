import schemas.wallet as schemas
from sqlalchemy.orm import Session
import data.models as models
from sqlalchemy.exc import IntegrityError


class WalletRepository:
	def __init__(self, db:Session):
		self.db = db

	def get_by_household_id(self, household_id: str):
		return self.db.query(models.Wallet).filter(models.Wallet.household_id == household_id).first()
	
	def get_by_wallet_address(self, wallet_address: str):
		return self.db.query(models.Wallet).filter(models.Wallet.wallet_address == wallet_address).first()
	
	def delete_by_household_id(self, household_id: str):
		wallet = self.get_by_household_id(household_id)
		if wallet:
			self.db.delete(wallet)
			self.db.commit()
			return True
		return False

	def delete_by_wallet_address(self, wallet_address: str):
		wallet = self.get_by_wallet_address(wallet_address)
		if wallet:
			self.db.delete(wallet)
			self.db.commit()
			return True
		return False

	# def update(self, wallet: schemas.WalletUpdate):
	# 	existing_wallet = self.get_by_household_id(wallet.household_id)
	# 	if existing_wallet:
	# 		for key, value in wallet.dict(exclude_unset=True).items():
	# 			setattr(existing_wallet, key, value)
	# 		self.db.commit()
	# 		self.db.refresh(existing_wallet)
	# 		return existing_wallet
	# 	return None

	def save(self, wallet: models.Wallet):
		self.db.add(wallet)
		try:
			self.db.commit()
		except IntegrityError as e:
			self.db.rollback()
			raise ValueError("Invalid household_id or duplicate wallet_address") from e
		self.db.refresh(wallet)
		return wallet

