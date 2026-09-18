from sqlalchemy.orm import Session
import data.models as models
from typing import Optional
 
 
class UserRepository:
    def __init__(self, db: Session):
        self.db = db
 
    def get_by_email(self, email):
        return self.db.query(models.User).filter(models.User.email == email).first()
 
    def get_by_location(self, location):
        return self.db.query(models.User).filter(models.User.household_location == location).first()
 
    def get_by_household_id(self, household_id: str) -> Optional[models.User]:
        return self.db.query(models.User).filter(models.User.household_id == household_id).first()
       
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

    def save_refresh_token(self, refresh_token: models.RefreshToken) -> models.RefreshToken:
        self.db.add(refresh_token)
        self.db.commit()
        self.db.refresh(refresh_token)
        return refresh_token
	
    def get_by_hashed_refresh_token(self, token_hash: str) -> Optional[models.RefreshToken]:
        return self.db.query(models.RefreshToken).filter(models.RefreshToken.token_hash == token_hash).first()
 
    def update_refresh_token(self, tokrn_hash: str) -> Optional[models.RefreshToken]:
        """Mark a refresh token as revoked."""
        update_token = self.db.query(models.RefreshToken).filter(models.RefreshToken.token_hash == tokrn_hash).first()
        if update_token:
            update_token.revoked = True
            self.db.commit()
            return update_token
        return None

    def save(self, user: models.User):
        self.db.add(user)
        self.db.commit()
        self.db.refresh(user)
        return user