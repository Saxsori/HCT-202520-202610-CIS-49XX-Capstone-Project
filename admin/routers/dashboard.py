from fastapi import APIRouter, Depends, Request
from data.database import get_db
from fastapi.templating import Jinja2Templates
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session
from data.repositories.user_repository import UserRepository
from core.admin_guard import require_admin
import logging
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from services.dashboard_service import DashboardService
from services.user_service import UserService
from services.metrics_service import MetricsService


router = APIRouter()
templates = Jinja2Templates(directory="templates")
logger = logging.getLogger(__name__)


@router.get("/systemDashboard", response_class=HTMLResponse)
def system_dashboard(request: Request, admin=Depends(require_admin)):
    d, m, error = None, None, None
    try:
        d = DashboardService.get_dashboard()
    except Exception as e:
        logger.error(f"Dashboard: {e}")
        error = "Could not load dashboard data from the energyhub."
    try:
        m = MetricsService.get_metrics()
    except Exception:
        m = None
 
    tz = timezone.utc
    if d:
        try:
            tz = ZoneInfo(d.context.timezone)
        except Exception:
            pass

    hh = None
    tx_change = None
    if d and d.day.tx_count_yesterday_so_far:
        tx_change = (d.day.tx_count - d.day.tx_count_yesterday_so_far) / d.day.tx_count_yesterday_so_far * 100
 
    return templates.TemplateResponse("dashboard.html", {
        "request": request, "admin": admin, "active_nav": "dashboard",
        "d": d, "m": m, "hh": hh, "tz": tz, "tx_change": tx_change, "error": error,
        "today": datetime.now(tz).strftime("%A, %B %d, %Y"),
    })
