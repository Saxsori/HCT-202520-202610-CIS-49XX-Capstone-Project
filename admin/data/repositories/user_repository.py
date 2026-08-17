from sqlalchemy.orm import Session
import data.models as models
from typing import Optional
 
 
class UserRepository:
    def __init__(self, db: Session):
        self.db = db
 
    def get_by_email(self, email):
        return self.db.query(models.User).filter(models.User.Email == email).first()
 
    def get_by_location(self, location):
        return self.db.query(models.User).filter(models.User.HouseholdLocation == location).first()
 
    def get_by_household_id(self, household_id: str) -> Optional[models.User]:
        return self.db.query(models.User).filter(models.User.householdID == household_id).first()
       
    def get_by_hashed_credentials(self, hashed_household_id: str, hashed_pin: str) -> Optional[models.User]:
        return (
            self.db.query(models.User)
            .filter(
                models.User.householdID == hashed_household_id,
                models.User.pin == hashed_pin,
            )
            .first()
        )
       
    def get_by_id(self, user_id: int) -> Optional[models.User]:
        return self.db.query(models.User).filter(models.User.id == user_id).first()
 
    def get_all(self):
        return self.db.query(models.User).all()
 
    def save(self, user: models.User):
        self.db.add(user)
        self.db.commit()
        self.db.refresh(user)
        return user