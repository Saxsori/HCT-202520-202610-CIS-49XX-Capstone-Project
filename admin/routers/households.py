from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session

from core.admin_guard import require_admin
from core.config import settings
from data.database import get_db
from data.repositories.user_repository import UserRepository
from schemas.household import Period
from services.household_service import HouseholdService

router = APIRouter()
templates = Jinja2Templates(directory="templates")


def get_household_service(db: Session = Depends(get_db)) -> HouseholdService:
    return HouseholdService(
        UserRepository(db),
        settings.DOCKER_ENERGYHUB_URL,
        tz_name=settings.LOCAL_TIMEZONE,
        silent_after_minutes=settings.SILENT_AFTER_MINUTES,
    )


@router.get("/manageHousehold", response_class=HTMLResponse)
def manage(request: Request,
           period: Period = Query(Period.DAY),
           admin=Depends(require_admin),
           service: HouseholdService = Depends(get_household_service)):
    return templates.TemplateResponse("manage_household.html", {
        "request": request,
        "admin": admin,
        "active_nav": "households",
        "overview": service.get_overview(period),
    })
