from typing import Optional
 
import data.models as models
 
from core.security import hash_value
from data.repositories.user_repository import UserRepository
from data.repositories.admin_repository import AdminRepository
 
 
class AuthService:
    def __init__(self, user_repo: UserRepository, admin_repo: AdminRepository):
        self.user_repo = user_repo
        self.admin_repo = admin_repo
 
    def login_household(self, household_id: str, pin: str) -> Optional[models.User]:
        return self.user_repo.get_by_hashed_credentials(
            hash_value(household_id), hash_value(pin)
        )
 
    def login_admin(self, username: str, password: str) -> Optional[models.Admin]:
        admin = self.admin_repo.get_by_username(username)
        if not admin or hash_value(password) != admin.hashed_password:
            return None
        return admin
 
 
 