from fastapi import APIRouter, Depends, HTTPException, status
from services.metrics_service import get_metrics
import logging

logging.basicConfig(level=logging.INFO)
router = APIRouter()
logger = logging.getLogger(__name__)

@router.get("/metrics", status_code=status.HTTP_200_OK)
def fetch_metrics():
	logger.info("Fetching metrics from relayer")
	try:
		metrics = get_metrics()
		logger.info("Successfully fetched metrics from relayer")
		return metrics
	except Exception as e:
		logger.error(f"Error occurred while fetching metrics: {e}")
		raise HTTPException(status_code=500, detail="Error fetching metrics from relayer")
