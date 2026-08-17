import random
import string
from typing import List, Optional, Tuple
 
import data.models as models
import schemas.user as schemas
 
from core.security import hash_value
from data.repositories.user_repository import UserRepository
from services.deployment_service import deploy_household_sim
 
 
class UserService:
    def __init__(self, repo: UserRepository):
        self.repo = repo
 
    def register(self, data: schemas.UserCreate, vulnerability_flags: Optional[List[str]]) -> models.User:
        if self.repo.get_by_email(data.Email):
            raise ValueError("Email already registered")
        if self.repo.get_by_location(data.HouseholdLocation):
            raise ValueError("Household location already registered")
 
        hid, pin = self._generate_credentials()
        flags = data.vulnerabilityFlag
        if vulnerability_flags is not None:
            flags = ",".join(vulnerability_flags) if vulnerability_flags else None
 
        user = models.User(
            householdID=hash_value(hid),
            pin=hash_value(pin),
            firstName=data.firstName,
            lastName=data.lastName,
            Email=data.Email,
            householdType=data.householdType,
            HouseholdLocation=data.HouseholdLocation,
            vulnerabilityFlag=flags,
        )
 
        saved = self.repo.save(user)
 
        deploy_household_sim(hid, saved.householdType)
 
        return saved, hid, pin
 
    def _generate_credentials(self):
        while True:
            hid = "HH-" + "".join(random.choices(string.digits, k=4))
            if not self.repo.get_by_hashed_id(hash_value(hid)):
                return hid, "".join(random.choices(string.digits, k=4))
 
    def verify_household_exists(self, household_id: str) -> bool:
        return self.repo.get_by_hashed_household_id(hash_value(household_id)) is not None
 
    def get_user(self, user_id: int) -> Optional[models.User]:
        return self.repo.get_by_id(user_id)
 
    def get_all_users(self):
        return self.repo.get_all()
 
 