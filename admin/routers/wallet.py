from fastapi import APIRouter
import schemas.wallet as schemas
from sqlalchemy.orm import Session
from fastapi import Depends, HTTPException, status
from data.database import get_db
from data.repositories.wallet_repository import WalletRepository
from data.repositories.onboarding_status_repository import OnboardingStatusRepository
from services.onboarding_status_service import OnboardingStatusService
from services.wallet_service import WalletService
import logging

logging.basicConfig(level=logging.INFO)
router = APIRouter()
logger = logging.getLogger(__name__)

def get_wallet_service(db: Session = Depends(get_db)) -> WalletService:
	return WalletService(WalletRepository(db))

def get_onboarding_status_service(db: Session = Depends(get_db)) -> OnboardingStatusService:
	return OnboardingStatusService(OnboardingStatusRepository(db))


@router.post("/api/wallet/connect", status_code=status.HTTP_201_CREATED)
def connect_wallet(wallet: schemas.WalletCreate, wallet_service: WalletService = Depends(get_wallet_service), onboarding_status_service: OnboardingStatusService = Depends(get_onboarding_status_service)):
	logger.info(f"Attempting to connect wallet: {wallet.address} for household: {wallet.householdId}, signature: {wallet.signature}	")
	try:
		saved_wallet = wallet_service.register_wallet(wallet)
		isAlreadyOnBoarded = onboarding_status_service.check_onboarding_status(wallet.householdId)
		if not isAlreadyOnBoarded:
			onboarding_status_service.mint_onboarding_balance(wallet)
	except ValueError as e:
		logger.error(f"Error occurred while connecting wallet: {e}")
		raise HTTPException(status_code=400, detail=str(e))
	
	logger.info(f"New wallet connected: {saved_wallet.wallet_address}")
	return saved_wallet



@router.delete("/api/wallet/disconnect/{household_id}", status_code=status.HTTP_200_OK)
def disconnect_wallet(household_id: str, service: WalletService = Depends(get_wallet_service)):
	logger.info(f"Attempting to disconnect wallet for household: {household_id}")
	success = service.disconnect_wallet(household_id)
	if not success:
		raise HTTPException(status_code=404, detail="Wallet not found for the given household ID")
	logger.info(f"Wallet disconnected for household: {household_id}")
	return {"detail": "Wallet disconnected successfully"}



@router.get("/api/wallet/{household_id}", response_model=schemas.WalletUser, status_code=status.HTTP_200_OK)
def get_wallet(household_id: str, service: WalletService = Depends(get_wallet_service)):
	logger.info(f"Fetching wallet for household: {household_id}")
	wallet = service.get_wallet_by_household_id(household_id)
	if not wallet:
		raise HTTPException(status_code=404, detail="Wallet not found for the given household ID")
	logger.info(f"Wallet fetched for household: {household_id}")
	return wallet



@router.get("/api/wallet/address/{wallet_address}", response_model=schemas.WalletUser, status_code=status.HTTP_200_OK)
def get_wallet_by_address(wallet_address: str, service: WalletService = Depends(get_wallet_service)):
	logger.info(f"Fetching wallet for address: {wallet_address}")
	wallet = service.get_wallet_by_address(wallet_address)
	if not wallet:
		raise HTTPException(status_code=404, detail="Wallet not found for the given address")
	logger.info(f"Wallet fetched for address: {wallet_address}")
	return wallet