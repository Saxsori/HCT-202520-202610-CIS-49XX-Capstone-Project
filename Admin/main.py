# main.py
from fastapi import FastAPI, Depends, HTTPException, status, Request, Form
from fastapi.templating import Jinja2Templates
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session
import models
import schemas
from database import engine, get_db
from utils import hash_password

# Create database tables
models.Base.metadata.create_all(bind=engine)

app = FastAPI()

# Setup templates directory (create a "templates" folder next to main.py)
templates = Jinja2Templates(directory="templates")

# --------------------- API endpoint (JSON) ---------------------
@app.post("/register", response_model=schemas.UserOut, status_code=status.HTTP_201_CREATED)
def register(user: schemas.UserCreate, db: Session = Depends(get_db)):
    # Check if username already exists
    db_user = db.query(models.User).filter(models.User.username == user.username).first()
    if db_user:
        raise HTTPException(status_code=400, detail="Username already registered")
    # Check if email already exists
    db_email = db.query(models.User).filter(models.User.email == user.email).first()
    if db_email:
        raise HTTPException(status_code=400, detail="Email already registered")

    # Hash the password and create new user
    hashed_pw = hash_password(user.password)
    new_user = models.User(
        username=user.username,
        email=user.email,
        hashed_password=hashed_pw
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return new_user

# --------------------- HTML form (web page) ---------------------
@app.get("/register-page", response_class=HTMLResponse)
def register_form(request: Request):
    return templates.TemplateResponse("register.html", {"request": request})

# Handle form submission (POST from the HTML page)
@app.post("/register-form")
async def register_form_submit(
    request: Request,
    username: str = Form(...),
    email: str = Form(...),
    password: str = Form(...),
    db: Session = Depends(get_db)
):
    # Reuse the same logic as the JSON endpoint
    user_data = schemas.UserCreate(username=username, email=email, password=password)
    try:
        # Call the same logic but without raising HTTPException directly
        db_user = db.query(models.User).filter(models.User.username == username).first()
        if db_user:
            return templates.TemplateResponse("register.html", {"request": request, "error": "Username already exists"})
        db_email = db.query(models.User).filter(models.User.email == email).first()
        if db_email:
            return templates.TemplateResponse("register.html", {"request": request, "error": "Email already exists"})

        new_user = models.User(
            username=username,
            email=email,
            hashed_password=hash_password(password)
        )
        db.add(new_user)
        db.commit()
        db.refresh(new_user)
        # After successful registration, redirect to a login page or show a success page
        return templates.TemplateResponse("success.html", {"request": request, "username": username})
    except Exception as e:
        return templates.TemplateResponse("register.html", {"request": request, "error": str(e)})