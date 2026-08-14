from fastapi import FastAPI, Depends, HTTPException, status, Request, Form
from fastapi.templating import Jinja2Templates
from fastapi.responses import HTMLResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from typing import List, Optional
from pydantic import BaseModel
import random
import string
import hashlib

import simulator.data.models as models
import simulator.application.schemas as schemas

from data.database import engine, get_db
from application.deployment_service import deploy_household_sim
from application.admin_service import create_admin_if_missing


# houseold id format: HH-1234 and pin is 4 digit number, both generated randomly and stored hashed in DB. This is for the login endpoint used by the Vue.js frontend. 
# The deploy_household_sim function can be called from the ManageHousehold page to start a new simulator container for a specific household ID and type (prosumer or consumer).
# The simulator will send energy data to the relayer at regular intervals, which can be monitored on the SystemDashboard page.
class LoginRequest(BaseModel):
    householdID: str
    pin: str


models.Base.metadata.create_all(bind=engine)
app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:8100", "http://localhost:8080", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

templates = Jinja2Templates(directory="templates")

@app.on_event("startup")
async def startup_event():
    create_admin_if_missing()

@app.get("/", response_class=HTMLResponse)
def home(request: Request, db: Session = Depends(get_db)):
    users = db.query(models.User).all()
    return templates.TemplateResponse("login.html", {"request": request, "users": users})


@app.get("/ManageHousehold", response_class=HTMLResponse)
def manage(request: Request, db: Session = Depends(get_db)):
    users = db.query(models.User).all()
    return templates.TemplateResponse("manage-household.html", {"request": request, "users": users})


@app.get("/systemDashboard", response_class=HTMLResponse)
def system_dashboard(request: Request, db: Session = Depends(get_db)):
    users = db.query(models.User).all()
    return templates.TemplateResponse("system-dashboard.html", {"request": request, "users": users})


@app.post("/api/login")
def login(login_data: LoginRequest, db: Session = Depends(get_db)):
    """
    Login endpoint for Vue.js frontend using Household ID and PIN
    """
    # Hash the provided household ID and PIN for comparison
    hashed_householdID = hash_value(login_data.householdID)
    hashed_pin = hash_value(login_data.pin)
    
    # Find user by hashed household ID and PIN
    user = db.query(models.User).filter(
        models.User.householdID == hashed_householdID,
        models.User.pin == hashed_pin
    ).first()
    
    if user:
        return {
            "success": True,
            "message": "Login successful",
            "user": {
                "id": user.id,
                "firstName": user.firstName,
                "lastName": user.lastName,
                "email": user.Email,
                "householdLocation": user.HouseholdLocation,
                "householdID": login_data.householdID,  # Return plain ID for display
                "vulnerabilityFlag": user.vulnerabilityFlag
            }
        }
    else:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED, 
            detail="Invalid Household ID or PIN"
        )


@app.get("/api/verify-household/{household_id}")
def verify_household(household_id: str, db: Session = Depends(get_db)):
    """Check if household ID exists (without revealing PIN)"""
    hashed_id = hash_value(household_id)
    user = db.query(models.User).filter(models.User.householdID == hashed_id).first()
    return {"exists": user is not None}


@app.get("/api/user/{user_id}")
def get_user(user_id: int, db: Session = Depends(get_db)):
    """Get user by ID"""
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return {
        "id": user.id,
        "firstName": user.firstName,
        "lastName": user.lastName,
        "email": user.Email,
		"householdType": user.householdType,
        "householdLocation": user.HouseholdLocation
    }


@app.post("/register", response_model=schemas.UserOut, status_code=status.HTTP_201_CREATED)
def register(user: schemas.UserCreate, db: Session = Depends(get_db)):
	if db.query(models.User).filter(models.User.Email == user.Email).first():
		raise HTTPException(status_code=400, detail="Email already registered")
	if db.query(models.User).filter(models.User.HouseholdLocation == user.HouseholdLocation).first():
		raise HTTPException(status_code=400, detail="Household location already registered")
		
	hid = generate_household_id(db)
	pin = generate_pin()
	
	new_user = models.User(
		householdID=hash_value(hid),
		pin=hash_value(pin),
		firstName=user.firstName,
		lastName=user.lastName,
		Email=user.Email,
		householdType=user.householdType,
		HouseholdLocation=user.HouseholdLocation,
		vulnerabilityFlag=user.vulnerabilityFlag
	)
	db.add(new_user)
	db.commit()
	db.refresh(new_user)
	# log into console for testing, but in production this should be sent securely to the user via email or shown once on a success page
	# fast api log into console [info]
	logger.info(f"New user registered: {user.firstName} {user.lastName}, Household ID: {hid}, PIN: {pin}")
	
	deploy_household_sim(hid, user.householdType)
	return new_user


@app.get("/register-page", response_class=HTMLResponse)
def register_form(request: Request):
    return templates.TemplateResponse("register.html", {"request": request})


@app.post("/register-form")
async def register_form_submit(
    request: Request,
    firstName: str = Form(...),
    lastName: str = Form(...),
    email: str = Form(...),
    HouseholdLocation: str = Form(...),
    vulnerabilityFlag: Optional[List[str]] = Form(None),
    householdType: str = Form(...),
    db: Session = Depends(get_db)
):
	try:
		if db.query(models.User).filter(models.User.Email == email).first():
			return templates.TemplateResponse("register.html", {"request": request, "error": "Email already exists"})
		if db.query(models.User).filter(models.User.HouseholdLocation == HouseholdLocation).first():
			return templates.TemplateResponse("register.html", {"request": request, "error": "Location already registered"})
		
		
		flags = ",".join(vulnerabilityFlag) if vulnerabilityFlag else None
		hid   = generate_household_id(db)
		pin   = generate_pin()
		
		new_user = models.User(
			householdID=hash_value(hid),
			pin=hash_value(pin),
			firstName=firstName,
			lastName=lastName,
			Email=email,
			householdType=householdType,
			HouseholdLocation=HouseholdLocation,
            vulnerabilityFlag=flags
		)
		db.add(new_user)
		db.commit()
		db.refresh(new_user)
		deploy_household_sim(hid, new_user.householdType)

		return templates.TemplateResponse("success.html", {
			"request": request,
			"firstName": firstName,
			"householdID": hid,
			"pin": pin
		})
	except Exception as e:
		return templates.TemplateResponse("register.html", {"request": request, "error": str(e)})

class AdminLoginRequest(BaseModel):
    username: str
    password: str
 
@app.post("/api/admin/login")
def admin_login(credentials: AdminLoginRequest, db: Session = Depends(get_db)):
    admin = db.query(models.Admin).filter(
        models.Admin.username == credentials.username
    ).first()
 
    if not admin or hash_value(credentials.password) != admin.hashed_password:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid admin credentials"
        )
 
    return {
        "success": True,
        "message": "Admin login successful",
        "user": {
            "username": admin.username,
            "role": admin.role
        }
    }




def hash_value(value: str) -> str:
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


def generate_household_id(db):
    while True:
        hid = "HH-" + "".join(random.choices(string.digits, k=4))
        if not db.query(models.User).filter(models.User.householdID == hash_value(hid)).first():
            return hid


def generate_pin():
    return "".join(random.choices(string.digits, k=4))