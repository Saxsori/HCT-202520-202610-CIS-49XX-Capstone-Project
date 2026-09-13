from fastapi import APIRouter, Depends, HTTPException, status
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


@router.get("/api/auth/me", response_model=UserOut)
def get_me(service: AuthService = Depends(get_auth_service), credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme)):
	"""Get the current logged-in user."""
	return service.get_current_user(credentials)


@router.post("/api/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(payload: LogoutRequest, service: AuthService = Depends(get_auth_service)):
    """Logout endpoint."""
    service.logout_household(payload.refresh_token)


@router.post("/api/auth/refresh", response_model=TokenPair)
def refresh(payload: RefreshTokenRequest, service: AuthService = Depends(get_auth_service)):
    """Refresh endpoint."""
    return service.refresh_access_token(payload.refresh_token)


@router.post("/api/admin/login")
def admin_login(credentials: AdminLoginRequest, service: AuthService = Depends(get_auth_service)):
    admin = service.login_admin(credentials.username, credentials.password)
    if not admin:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid admin credentials",
        )
    return {
        "success": True,
        "message": "Admin login successful",
        "user": {"username": admin.username, "role": admin.role},
    }
