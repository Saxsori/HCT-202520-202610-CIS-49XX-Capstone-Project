from pydantic import BaseModel, EmailStr
from typing import Optional
from enum import IntEnum
 
class UserCreate(BaseModel):
    firstName: str
    lastName: str
    Email: EmailStr
    HouseholdLocation: str
    vulnerabilityFlag: Optional[str] = None
    householdType: str
 
class UserOut(BaseModel):
    id: int
    householdID: str
    pin: str
    firstName: str
    lastName: str
    Email: str
    householdType: str
    HouseholdLocation: str
    vulnerabilityFlag: Optional[str] = None
   
    class Config:
        from_attributes = True
 
 
 
class VulnerabilityType(IntEnum):
    ELDERLY = 2
    CHILDREN = 3
    MEDICAL_EQUIPMENT = 5



