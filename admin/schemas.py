from pydantic import BaseModel, EmailStr
from typing import Optional

class UserCreate(BaseModel):
    firstName: str
    lastName: str
    Email: EmailStr
    HouseholdLocation: str
    vulnerabilityFlag: Optional[str] = None

class UserOut(BaseModel):
    id: int
    householdID: str
    pin: str
    firstName: str
    lastName: str
    Email: str
    HouseholdLocation: str
    vulnerabilityFlag: Optional[str] = None

    class Config:
        from_attributes = True