import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from jose import jwt, JWTError
from core.config import settings
from passlib.context import CryptContext


pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def hash_password(password: str) -> str:
	"""Hash a password using bcrypt."""
	return pwd_context.hash(password)


def verify_password(password: str, hashed_password: str) -> bool:
	"""Verify a password against its hash."""
	return pwd_context.verify(password, hashed_password)



def create_access_token(subject: str, token_type: str = "access", role: str = "user") -> str:
	"""Create a JWT access token."""
	expires = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
	to_encode = {"sub": subject, "iat": datetime.now(timezone.utc), "exp": expires, "type": token_type, "role": role}
	return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)



def decode_access_token(token: str, expected_type: str = "access") -> str | None:
	"""Decode a JWT access token and return the subject."""
	try:
		payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
		if payload.get("type") != expected_type:
			return None
		return payload.get("sub")
	except JWTError:
		return None


def generate_refresh_token(length: int = 32) -> str:
	"""Generate a secure random refresh token."""
	return secrets.token_hex(length)


def hash_refresh_token(token: str) -> str:
	"""Hash a refresh token using SHA-256."""
	return hashlib.sha256(token.encode()).hexdigest()

