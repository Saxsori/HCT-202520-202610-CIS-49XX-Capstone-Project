from pydantic import BaseModel
import uuid


class WalletCreate(BaseModel):
	address: str
	householdId: str
	signature: str


class WalletUser(BaseModel):
	id: uuid.UUID
	wallet_address: str
	household_id: str

	class Config:
		orm_mode = True

