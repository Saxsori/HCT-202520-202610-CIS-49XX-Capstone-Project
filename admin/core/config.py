from pydantic_settings import BaseSettings
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent

class Settings(BaseSettings):

	DATABASE_URL: str
	SECRET_KEY: str
	ALGORITHM: str
	ACCESS_TOKEN_EXPIRE_MINUTES: int
	REFRESH_TOKEN_EXPIRE_DAYS: int
	ENVIRONMENT: str
	DOCKER_ENERGYHUB_URL: str
	DEPLOYER_PRIVATE_KEY: str
	ETHEREUM_RPC_URL: str
	WALLET_SIGNATURE_MESSAGE: str
	# VITE_URL: str
	# IONIC_URL: str
	# WEB_SQLITE_URL: str
	ENERGYHUB_URL: str
	ADMIN_USERNAME: str
	ADMIN_PASSWORD: str
	LOCAL_TIMEZONE: str
	SILENT_AFTER_MINUTES: int = 2


	class Config:
		env_file = f"{BASE_DIR}/.env"

settings = Settings()
