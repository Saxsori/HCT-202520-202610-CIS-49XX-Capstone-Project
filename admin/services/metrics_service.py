import requests
from schemas.metrics import SystemMetrics
from core.config import settings
import logging


logger = logging.getLogger(__name__)
 

class MetricsService:
	@staticmethod
	def get_metrics() -> SystemMetrics:
		response = requests.get(f"{settings.RELAYER_URL_DOCKER}/metrics")
		if response.status_code != 200:
			logger.error("Error fetching metrics from relayer")
			raise Exception("Error fetching metrics from relayer")
		logger.info("Successfully fetched metrics from relayer")
		return SystemMetrics.model_validate(response.json())
