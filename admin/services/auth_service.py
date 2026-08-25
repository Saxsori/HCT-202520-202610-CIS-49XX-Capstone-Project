from typing import Optional

import data.models as models
 
from data.repositories.user_repository import UserRepository
from data.repositories.admin_repository import AdminRepository
from core.security import verify_password


class AuthService:
	def __init__(self, user_repo: UserRepository, admin_repo: AdminRepository):
		self.user_repo = user_repo
		self.admin_repo = admin_repo

	def login_household(self, household_id: str, pin: str) -> Optional[models.User]:
		user = self.user_repo.get_by_household_id(household_id)
		if not user:
			return None
		
		if not verify_password(pin, user.pin):
			return None
		return user

	def login_admin(self, username: str, password: str) -> Optional[models.Admin]:
		admin = self.admin_repo.get_by_username(username)
		if not admin:
			return None
		
		if not verify_password(password, admin.hashed_password):
			return None
		return admin

