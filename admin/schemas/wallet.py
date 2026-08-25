from pydantic import BaseModel

class WalletCreate(BaseModel):
	address: str
	householdId: str
	signature: str
