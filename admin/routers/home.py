from fastapi import APIRouter, Depends, Request
from data.database import get_db
from fastapi.templating import Jinja2Templates
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session
from data.repositories.user_repository import UserRepository
 
router = APIRouter()
templates = Jinja2Templates(directory="templates")
 
 
@router.get("/", response_class=HTMLResponse)
def home(request: Request, db: Session = Depends(get_db)):
    users = UserRepository(db).get_all()
    return templates.TemplateResponse("login.html", {"request": request, "users": users})
 