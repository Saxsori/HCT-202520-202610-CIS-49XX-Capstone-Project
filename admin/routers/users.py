from fastapi import APIRouter, Depends, Request, HTTPException, status, Form
from typing import List, Optional
from data.database import get_db
from fastapi.templating import Jinja2Templates
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session
from data.repositories.user_repository import UserRepository
from services.user_service import UserService
import schemas.user as schemas
import logging
from core.admin_guard import require_admin



router = APIRouter()
templates = Jinja2Templates(directory="templates")
logger = logging.getLogger(__name__)



def get_user_service(db: Session = Depends(get_db)) -> UserService:
    return UserService(UserRepository(db))


 
@router.get("/registerHousehold", response_class=HTMLResponse)
def register_form(request: Request, admin=Depends(require_admin)):
    return templates.TemplateResponse("register.html", {"request": request})


@router.post("/register", response_model=schemas.UserOut, status_code=status.HTTP_201_CREATED)
def register(user: schemas.UserCreate, service: UserService = Depends(get_user_service)):
    try:
        saved, hid, pin = service.register(user)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
 
    # TODO: in production, deliver hid/pin securely (email) instead of logging
    logger.info(f"New user registered: {user.first_name} {user.last_name}, Household ID: {hid}, PIN: {pin}")
    return saved


@router.get("/api/user/{user_id}")
def get_user(user_id: int, service: UserService = Depends(get_user_service)):
    """Get user by ID"""
    user = service.get_user(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return {
        "id": user.id,
        "firstName": user.firstName,
        "lastName": user.lastName,
        "email": user.email,
        "householdType": user.householdType,
        "householdLocation": user.householdLocation
    }


@router.get("/registerForm", response_class=HTMLResponse)
def register_form(request: Request, admin=Depends(require_admin)):
    return templates.TemplateResponse("register.html", {"request": request})


@router.post("/registerForm")
async def register_form_submit(
    request: Request,
    firstName: str = Form(...),
    lastName: str = Form(...),
    email: str = Form(...),
    HouseholdLocation: str = Form(...),
    vulnerabilityFlag: Optional[List[str]] = Form(None),
    householdType: str = Form(...),
    service: UserService = Depends(get_user_service),
):
    try:
        user_data = schemas.UserCreate(
            firstName=firstName,
            lastName=lastName,
            email=email,
            householdLocation=HouseholdLocation,
            householdType=householdType,
            vulnerabilityFlag=vulnerabilityFlag
        )
        saved, hid, pin = service.register(user_data, vulnerability_flags=vulnerabilityFlag)
    except ValueError as e:
        return templates.TemplateResponse("register.html", {"request": request, "error": str(e)})
 
    logger.info(f"New user registered: {firstName} {lastName}, Household ID: {hid}, PIN: {pin}")
 
    return templates.TemplateResponse(
        "registration_success.html",
        {"request": request, "firstName": firstName, "householdID": hid, "pin": pin},
    )


@router.get("/api/verify-household/{household_id}")
def verify_household(household_id: str, service: UserService = Depends(get_user_service)):
    """Check if household ID exists (without revealing PIN)"""
    return {"exists": service.verify_household_exists(household_id)}

