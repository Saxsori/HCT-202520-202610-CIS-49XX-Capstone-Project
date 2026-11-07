from typing import Optional
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import HTMLResponse
from fastapi.templating import Jinja2Templates
from sqlalchemy.orm import Session

from core.admin_guard import require_admin
from core.config import settings
from data.database import get_db
from data.repositories.user_repository import UserRepository
from services.settlement_service import SettlementService


router = APIRouter()
templates = Jinja2Templates(directory="templates")


def get_settlement_service(db: Session = Depends(get_db)) -> SettlementService:
	return SettlementService(UserRepository(db), settings.ENERGYHUB_URL_DOCKER, tz_name=settings.LOCAL_TIMEZONE)


@router.get("/settlements", response_class=HTMLResponse)
def settlements(request: Request,
				range_key: str = Query("today", alias="range"),
				start: Optional[str] = None,
				end: Optional[str] = None,
				household: Optional[str] = None,
				page: int = Query(1, ge=1),
				admin=Depends(require_admin),
				service: SettlementService = Depends(get_settlement_service)):

	def url_with(**overrides) -> str:
		"""Current URL with some query params changed (None removes one), for pagination and links."""
		params = dict(request.query_params)
		for k, v in overrides.items():
			if v is None:
				params.pop(k, None)
			else:
				params[k] = v
		return f"{request.url.path}?{urlencode(params)}"

	return templates.TemplateResponse("settlements.html", {
		"request": request,
		"admin": admin,
		"active_nav": "settlements",
		"view": service.get_page(range_key, start, end, household, page),
		"url_with": url_with,
	})
