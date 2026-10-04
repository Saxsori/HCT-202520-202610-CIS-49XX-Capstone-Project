from pydantic import BaseModel, EmailStr
from typing import Optional
from enum import IntEnum
from uuid import UUID
from datetime import datetime
from typing import List
from typing import Union

class UserCreate(BaseModel):
    firstName: str
    lastName: str
    email: EmailStr
    householdLocation: str
    vulnerabilityFlag: Optional[List[str]] = None
    householdType: str


class UserOut(BaseModel):
    id: UUID
    household_id: str
    hashed_password: str
    first_name: str
    last_name: str
    email: str
    household_type: str
    household_location: str
    vulnerability_flag: Optional[Union[str, List[str]]] = None 
    created_at: datetime
    is_active: bool

    class Config:
        from_attributes = True
        from_orm = True
 

class VulnerabilityType(IntEnum):
    ELDERLY = 2
    CHILDREN = 3
    MEDICAL_EQUIPMENT = 5



