import requests
from schemas.metrics import SystemMetrics
from core.config import settings
import logging


logger = logging.getLogger(__name__)
 

class MetricsService:
	@staticmethod
	def get_metrics() -> SystemMetrics:
		response = requests.get(f"{settings.ENERGYHUB_URL_DOCKER}/metrics")
		# Check if the response is successful < 200  or >= 300
		if response.status_code < 200 or response.status_code >= 300:
			logger.error(f"[Admin] [Metric Service] Error fetching metrics from energyhub {response.url} {response.status_code} {response.json()}")
			raise Exception("Error fetching metrics from energyhub")
		logger.info(f"[Admin] [Metric Service] Successfully fetched metrics from energyhub {response.url} {response.status_code} {response.json()}")
		return SystemMetrics.model_validate(response.json())
