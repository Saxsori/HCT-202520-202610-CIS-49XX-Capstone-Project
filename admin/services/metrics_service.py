import requests
import logging
from core.config import settings

logger = logging.getLogger(__name__)

# http request to relayer
def get_metrics():
    response = requests.get(f"{settings.RELAYER_URL_DOCKER}/metrics")
    if response.status_code == 200:
        logger.info("Successfully fetched metrics from relayer")
        return response.json()
    else:
        logger.error("Error fetching metrics from relayer")
        raise Exception("Error fetching metrics from relayer")
    return response.json()
