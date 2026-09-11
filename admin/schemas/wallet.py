from pydantic import BaseModel


class WalletCreate(BaseModel):
	address: str
	householdId: str
	signature: str


class WalletUser(BaseModel):
	id: int
	wallet_address: str
	household_id: str

	class Config:
		orm_mode = True

