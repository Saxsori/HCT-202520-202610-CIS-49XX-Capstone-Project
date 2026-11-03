from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates
from core.admin_guard import require_admin
from schemas.metrics import SystemMetrics
from datetime import datetime
import logging
from services.metrics_service import MetricsService


logger = logging.getLogger(__name__)
router = APIRouter()
templates = Jinja2Templates(directory="templates")



@router.get("/metrics", status_code=status.HTTP_200_OK,
            response_model=SystemMetrics, response_model_by_alias=True)
def fetch_metrics():
    logger.info("Fetching metrics from energyhub")
    try:
        return MetricsService.get_metrics()
    except Exception as e:
        logger.error(f"Error occurred while fetching metrics: {e}")
        raise HTTPException(status_code=500, detail="Error fetching metrics from energyhub")



@router.get("/systemMetrics", response_class=HTMLResponse)
def system_metrics(request: Request, admin=Depends(require_admin)):
    metrics, error = None, None
    try:
        metrics = MetricsService.get_metrics()
    except Exception as e:
        logger.error(f"Metrics page: {e}")
        error = "Could not load metrics from the energyhub."
    return templates.TemplateResponse("metrics.html", {
        "request": request, "admin": admin, "active_nav": "metrics",
        "m": metrics, "error": error,
        "today": datetime.now().strftime("%A, %B %d, %Y"),
    })
