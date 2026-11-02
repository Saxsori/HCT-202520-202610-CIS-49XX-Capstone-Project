from schemas.dashboard import DashboardPayload
import requests
import logging
from core.config import settings


logger = logging.getLogger(__name__)


class DashboardService:
	@staticmethod
	def get_dashboard() -> DashboardPayload:
		response = requests.get(f"{settings.RELAYER_URL_DOCKER}/dashboard", timeout=10)
		if response.status_code != 200:
			logger.error("Error fetching dashboard from relayer")
			raise Exception("Error fetching dashboard from relayer")
		logger.info(f"Dashboard fetched from relayer: {response.json()}")
		return DashboardPayload.model_validate(response.json())
