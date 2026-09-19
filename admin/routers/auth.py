from fastapi import APIRouter, Depends, HTTPException, status, Response
from pydantic import BaseModel
from sqlalchemy.orm import Session
from data.database import get_db
from data.repositories.user_repository import UserRepository
from data.repositories.admin_repository import AdminRepository
from services.auth_service import AuthService
from services.user_service import UserService
from core.security import hash_refresh_token, create_access_token, generate_refresh_token, verify_password
from schemas.user import UserOut
from schemas.auth import LoginRequest, LogoutRequest, RefreshTokenRequest, AdminLoginRequest, TokenPair
import data.models as models
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from core.config import settings


router = APIRouter()
bearer_scheme = HTTPBearer(auto_error=False)


def get_auth_service(db: Session = Depends(get_db)) -> AuthService:
    return AuthService(UserRepository(db), AdminRepository(db))
 
def get_user_service(db: Session = Depends(get_db)) -> UserService:
    return UserService(UserRepository(db))

 
# User Login For Mobile App Users
@router.post("/api/auth/login", response_model=TokenPair)
def login(payload: LoginRequest, service: AuthService = Depends(get_auth_service)):
	"""Login endpoint for the Vue.js frontend using Household ID and Password."""
	return service.login_household(payload.household_id, payload.password, payload.device_id)  # You can pass device_id if needed


@router.post("/api/auth/logout")
def logout(payload: LogoutRequest, service: AuthService = Depends(get_auth_service)):
	"""Logout endpoint for the Vue.js frontend."""
	service.logout_household(payload.refresh_token)
	return {"success": True, "message": "Logout successful"}


@router.get("/api/auth/me", response_model=UserOut)
def get_me(service: AuthService = Depends(get_auth_service), credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
	"""Get the current logged-in user."""
	return service.get_current_user(credentials)


@router.post("/api/admin/logout")
def admin_logout(response: Response):
	response.delete_cookie(key="admin_access_token", path="/")
	return {"success": True}


@router.post("/api/auth/refresh", response_model=TokenPair)
def refresh(payload: RefreshTokenRequest, service: AuthService = Depends(get_auth_service)):
    """Refresh endpoint."""
    return service.refresh_access_token(payload.refresh_token)


@router.post("/api/admin/login")
def admin_login(credentials: AdminLoginRequest, response: Response, service: AuthService = Depends(get_auth_service)):
    admin = service.login_admin(credentials.username, credentials.password)
    if not admin:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid admin credentials",
        )
    token = create_access_token(subject=admin.username, token_type="admin_access", role=admin.role)
    response.set_cookie(key="admin_access_token", value=token, httponly=True, secure=settings.ENVIRONMENT == "production", samesite="lax", max_age=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60, path="/")
    return {
        "success": True,
        "message": "Admin login successful",
        "user": {"username": admin.username, "role": admin.role},
    }
