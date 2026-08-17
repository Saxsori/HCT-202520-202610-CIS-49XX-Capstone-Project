from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
 
from data.database import get_db
from data.repositories.user_repository import UserRepository
from data.repositories.admin_repository import AdminRepository
from services.auth_service import AuthService
 
 
router = APIRouter()
 
 
class LoginRequest(BaseModel):
    householdID: str
    pin: str
 
 
class AdminLoginRequest(BaseModel):
    username: str
    password: str
 
 
def get_auth_service(db: Session = Depends(get_db)) -> AuthService:
    return AuthService(UserRepository(db), AdminRepository(db))
 
 
# User Login For Mobile App Users
@router.post("/api/login")
def login(login_data: LoginRequest, service: AuthService = Depends(get_auth_service)):
    """Login endpoint for the Vue.js frontend using Household ID and PIN."""
    user = service.login_household(login_data.householdID, login_data.pin)
 
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Household ID or PIN",
        )
 
    return {
        "success": True,
        "message": "Login successful",
        "user": {
            "id": user.id,
            "firstName": user.firstName,
            "lastName": user.lastName,
            "email": user.Email,
            "householdLocation": user.HouseholdLocation,
            "householdID": login_data.householdID,
            "vulnerabilityFlag": user.vulnerabilityFlag,
        },
    }
 
 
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
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel
from sqlalchemy.orm import Session
 
from data.database import get_db
from data.repositories.user_repository import UserRepository
from data.repositories.admin_repository import AdminRepository
from services.auth_service import AuthService
 
 
router = APIRouter()
 
 
class LoginRequest(BaseModel):
    householdID: str
    pin: str
 
 
class AdminLoginRequest(BaseModel):
    username: str
    password: str
 
 
def get_auth_service(db: Session = Depends(get_db)) -> AuthService:
    return AuthService(UserRepository(db), AdminRepository(db))
 
 
# User Login For Mobile App Users
@router.post("/api/login")
def login(login_data: LoginRequest, service: AuthService = Depends(get_auth_service)):
    """Login endpoint for the Vue.js frontend using Household ID and PIN."""
    user = service.login_household(login_data.householdID, login_data.pin)
 
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid Household ID or PIN",
        )
 
    return {
        "success": True,
        "message": "Login successful",
        "user": {
            "id": user.id,
            "firstName": user.firstName,
            "lastName": user.lastName,
            "email": user.Email,
            "householdLocation": user.HouseholdLocation,
            "householdID": login_data.householdID,
            "vulnerabilityFlag": user.vulnerabilityFlag,
        },
    }
 
 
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
 