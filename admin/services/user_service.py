import random
import string
from typing import List, Optional, Tuple
import data.models as models
import schemas.user as schemas
from core.security import hash_password, hash_refresh_token
from data.repositories.user_repository import UserRepository
from services.deployment_service import deploy_household_sim
from datetime import datetime
from fastapi import HTTPException, status

 
class UserService:
    def __init__(self, repo: UserRepository):
        self.repo = repo
 
    def register(self, data: schemas.UserCreate, vulnerability_flags: Optional[List[str]] = None) -> Tuple[models.User, str, str]:
        if self.repo.get_by_email(data.Email):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already registered")
        # if self.repo.get_by_location(data.HouseholdLocation):
        #     raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Household location already registered")

        hid, pin = self._generate_credentials()
        flags = data.vulnerabilityFlag
		# ! not sure why this is kinda redundant but it is, so I will leave it for now
        if vulnerability_flags is not None:
            flags = ",".join(vulnerability_flags) if vulnerability_flags else None
 
        user = models.User(
            household_id=hid,
            hashed_password=hash_password(pin),
            first_name=data.firstName,
            last_name=data.lastName,
            email=data.Email,
            household_type=data.householdType,
            household_location=data.HouseholdLocation,
            vulnerability_flag=flags,
			created_at=datetime.utcnow(),
			is_active=True,
        )
 
        saved = self.repo.save(user)
 
        deploy_household_sim(hid, saved.household_type)
 
        return saved, hid, pin
 
    def _generate_credentials(self):
        while True:
            hid = "HH-" + "".join(random.choices(string.digits, k=4))
            if not self.repo.get_by_household_id(hid):
                return hid, "".join(random.choices(string.digits, k=8))
 
    def verify_household_exists(self, household_id: str) -> bool:
        return self.repo.get_by_household_id(household_id) is not None
 
    def get_user(self, user_id: int) -> Optional[models.User]:
        return self.repo.get_by_id(user_id)
 
    def get_all_users(self):
        return self.repo.get_all()
	
