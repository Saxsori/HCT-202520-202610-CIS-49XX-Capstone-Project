from typing import Optional
import data.models as models
from data.repositories.user_repository import UserRepository
from data.repositories.admin_repository import AdminRepository
import bcrypt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from core.security import decode_access_token, verify_password, create_access_token, generate_refresh_token, hash_refresh_token
import schemas.auth as schemas
import schemas.user as user_schemas
from datetime import datetime, timedelta
from core.config import settings
import logging


logging.basicConfig(level=logging.INFO)

logger = logging.getLogger(__name__)


class AuthService:
	def __init__(self, user_repo: UserRepository, admin_repo: AdminRepository):
		self.user_repo = user_repo
		self.admin_repo = admin_repo
	
	def login_household(self, household_id: str, password: str, device_id: str | None = None) -> Optional[models.User]:
		user = self.user_repo.get_by_household_id(household_id)
		if not user or not verify_password(password, user.hashed_password):
			raise HTTPException(
				status_code=status.HTTP_401_UNAUTHORIZED,
				detail="Invalid household ID or password",
			)
		return self._issue_token_pair(user, device_id=device_id)

	def logout_household(self, refresh_token: str) -> None:
		token_hash = hash_refresh_token(refresh_token)
		self.user_repo.update_refresh_token(token_hash)

	def login_admin(self, username: str, password: str) -> Optional[models.Admin]:
		admin = self.admin_repo.get_by_username(username)
		if not admin:
			raise HTTPException(
				status_code=status.HTTP_401_UNAUTHORIZED,
				detail="Invalid username or password",
			)
		try:
			password_valid = bcrypt.checkpw(password.encode('utf-8'), admin.hashed_password.encode('utf-8'))
		except ValueError:
				logger.error("Invalid bcrypt hash for admin: %s" , username)
				raise HTTPException(
					status_code=status.HTTP_401_UNAUTHORIZED,
					detail="Invalid password hash",
				)
		if not password_valid:
			raise HTTPException(
				status_code=status.HTTP_401_UNAUTHORIZED,
				detail="Invalid password",
			)
		return admin 

	def refresh_access_token(self, refresh_token: str) -> schemas.TokenPair:
		token_hash = hash_refresh_token(refresh_token)
		refresh_token_record = self.user_repo.get_by_hashed_refresh_token(token_hash)
		if not refresh_token_record or refresh_token_record.revoked or refresh_token_record.expires_at < datetime.utcnow():
			raise HTTPException(
				status_code=status.HTTP_401_UNAUTHORIZED,
				detail="Invalid or revoked refresh token",
			)
		user = self.user_repo.get_by_household_id(refresh_token_record.household_id)
		if not user:
			raise HTTPException(
				status_code=status.HTTP_401_UNAUTHORIZED,
				detail="User not found",
			)
		return self._issue_token_pair(user, device_id=refresh_token_record.device_id)
	
	def get_current_user(self, credentials: HTTPAuthorizationCredentials | None) -> Optional[models.User]:
		if not credentials:
			raise HTTPException(
				status_code=status.HTTP_401_UNAUTHORIZED,
				detail="Not Authenticated",
			)
		user_id = decode_access_token(credentials.credentials)
		if not user_id:
			raise HTTPException(
				status_code=status.HTTP_401_UNAUTHORIZED,
				detail="Invalid token",
			)
		user = self.user_repo.get_by_household_id(user_id)
		if not user:
			raise HTTPException(
				status_code=status.HTTP_401_UNAUTHORIZED,
				detail="User not found",
			)
		return user_schemas.UserOut.from_orm(user)

	def save_refresh_token(self, household_id: str, access_token: str, refresh_token: str, device_id: str) -> models.RefreshToken:
		return self.user_repo.save_refresh_token(
			models.RefreshToken(
				household_id=household_id,
				token_hash=hash_refresh_token(refresh_token),
				device_id=device_id,
				expires_at=datetime.utcnow() + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
			)
		)

	def _issue_token_pair(self, user: models.User, device_id: str | None) -> schemas.TokenPair:
		access_token = create_access_token(user.household_id)
		refresh_token = generate_refresh_token()
		if self.save_refresh_token(user.household_id, access_token, refresh_token, device_id):
			return schemas.TokenPair(access_token=access_token, refresh_token=refresh_token)
		return None

