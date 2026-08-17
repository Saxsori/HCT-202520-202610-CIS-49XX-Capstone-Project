from typing import Optional

import data.models as models
 
from data.repositories.user_repository import UserRepository
from data.repositories.admin_repository import AdminRepository
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
 
class AuthService:
	def __init__(self, user_repo: UserRepository, admin_repo: AdminRepository):
		self.user_repo = user_repo
		self.admin_repo = admin_repo

	def login_household(self, household_id: str, pin: str) -> Optional[models.User]:
		user = self.user_repo.get_by_household_id(household_id)
		if not user:
			return None
		ph = PasswordHasher()
		try:
			ph.verify(user.pin, pin)
		except VerifyMismatchError:
			return None
		return user

	def login_admin(self, username: str, password: str) -> Optional[models.Admin]:
		admin = self.admin_repo.get_by_username(username)
		ph = PasswordHasher()
		try:
			ph.verify(admin.hashed_password, password)
			print("Verification Success: Password is correct!")
		except VerifyMismatchError:
			print("Verification Failed: Invalid password.")
			return None

		return admin
 
 
 