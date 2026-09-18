from fastapi import APIRouter, Depends, Request
from data.database import get_db
from fastapi.templating import Jinja2Templates
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session
from data.repositories.user_repository import UserRepository


router = APIRouter()
templates = Jinja2Templates(directory="templates")
 

@router.get("/", response_class=HTMLResponse)
def admin_login_page(request: Request, db: Session = Depends(get_db)):
	token = request.cookies.get("admin_access_token")
	if token:
		from core.security import decode_access_token
		username = decode_access_token(token, expected_type="admin_access")
		if username:
			from data.repositories.admin_repository import AdminRepository
			admin = AdminRepository(db).get_by_username(username)
			if admin:
				return templates.TemplateResponse("dashboard.html", {"request": request, "admin": admin, "active_nav": "dashboard"})
	return templates.TemplateResponse("login.html", {"request": request})
 