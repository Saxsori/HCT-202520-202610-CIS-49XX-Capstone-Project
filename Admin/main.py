from fastapi import FastAPI, Depends, HTTPException, status, Request, Form
from fastapi.templating import Jinja2Templates
from fastapi.responses import HTMLResponse
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from typing import List, Optional
import models, schemas, random, string, hashlib
from database import engine, get_db

models.Base.metadata.create_all(bind=engine)
app = FastAPI()

# Add CORS for Vue.js
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:8100", "http://localhost:8080", "*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

templates = Jinja2Templates(directory="templates")

def hash_value(value: str) -> str:
    return hashlib.sha256(value.encode('utf-8')).hexdigest()

def generate_household_id(db):
    while True:
        hid = "HH-" + "".join(random.choices(string.digits, k=4))
        if not db.query(models.User).filter(models.User.householdID == hash_value(hid)).first():
            return hid

def generate_pin():
    return "".join(random.choices(string.digits, k=4))

# --------------------- Manage page (home) ---------------------

@app.get("/", response_class=HTMLResponse)
def home(request: Request, db: Session = Depends(get_db)):
    users = db.query(models.User).all()
    return templates.TemplateResponse("systemDashboard.html", {"request": request, "users": users})

@app.get("/ManageHousehold", response_class=HTMLResponse)
def manage(request: Request, db: Session = Depends(get_db)):
    users = db.query(models.User).all()
    return templates.TemplateResponse("ManageHousehold.html", {"request": request, "users": users})

@app.get("/systemDashboard", response_class=HTMLResponse)
def system_dashboard(request: Request, db: Session = Depends(get_db)):
    users = db.query(models.User).all()
    return templates.TemplateResponse("systemDashboard.html", {"request": request, "users": users})

# --------------------- LOGIN CONTROLLER (Household ID + PIN) ---------------------
from pydantic import BaseModel

class LoginRequest(BaseModel):
    householdID: str  # Format: HH-XXXX
    pin: str          # 4-digit PIN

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
        "householdLocation": user.HouseholdLocation
    }

# --------------------- API endpoint (JSON) ---------------------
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
        HouseholdLocation=user.HouseholdLocation,
        vulnerabilityFlag=user.vulnerabilityFlag
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return new_user

# --------------------- HTML form ---------------------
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
            HouseholdLocation=HouseholdLocation,
            vulnerabilityFlag=flags
        )
        db.add(new_user)
        db.commit()
        db.refresh(new_user)

        # Pass plain values to success page — shown once, never stored plain
        return templates.TemplateResponse("success.html", {
            "request": request,
            "firstName": firstName,
            "householdID": hid,
            "pin": pin
        })
    except Exception as e:
        return templates.TemplateResponse("register.html", {"request": request, "error": str(e)})