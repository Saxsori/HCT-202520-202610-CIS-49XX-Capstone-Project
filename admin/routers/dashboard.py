from fastapi import APIRouter, Depends, Request
from data.database import get_db
from fastapi.templating import Jinja2Templates
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session
from data.repositories.user_repository import UserRepository
from core.admin_guard import require_admin


router = APIRouter()
templates = Jinja2Templates(directory="templates")
 
 
@router.get("/systemDashboard", response_class=HTMLResponse)
def system_dashboard(request: Request, admin=Depends(require_admin)):
    return templates.TemplateResponse("dashboard.html", {"request": request, "admin": admin, "active_nav": "dashboard"})