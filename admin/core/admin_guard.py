from fastapi import Request, Depends
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session
from data.database import get_db
from data.repositories.admin_repository import AdminRepository
from core.security import decode_access_token
import data.models as models


class AdminAuthRedirect(Exception):
	"""Raised when an admin page is accessed without a valid session; caught by the app-level handler."""
	pass


def require_admin(request: Request, db: Session = Depends(get_db)) -> models.Admin:
	token = request.cookies.get("admin_access_token")
	print(f"Admin session token: {token}")  # Debugging line
	if not token:
		raise AdminAuthRedirect()

	username = decode_access_token(token, expected_type="admin_access")
	print(f"Decoded admin username: {username}")  # Debugging line
	if not username:
		raise AdminAuthRedirect()

	admin = AdminRepository(db).get_by_username(username)
	if not admin:
		raise AdminAuthRedirect()

	return admin