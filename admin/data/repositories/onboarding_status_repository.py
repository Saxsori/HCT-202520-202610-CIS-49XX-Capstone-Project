import schemas.onboarding_status as schemas
from sqlalchemy.orm import Session
import data.models as models

class OnboardingStatusRepository:
	def __init__(self, db: Session):
		self.db = db

	def get_by_household_id(self, household_id: str):
		return self.db.query(models.OnboardingStatus).filter(models.OnboardingStatus.household_id == household_id).first()

	def save(self, onboarding_status: models.OnboardingStatus):
		self.db.add(onboarding_status)
		self.db.commit()
		self.db.refresh(onboarding_status)
		return onboarding_status

	def update(self, household_id: str, is_onboarded: bool, onboarding_at: str):
		onboarding_status = self.get_by_household_id(household_id)
		if onboarding_status:
			onboarding_status.is_onboarded = is_onboarded
			onboarding_status.onboarding_at = onboarding_at
			self.db.commit()
			self.db.refresh(onboarding_status)
			return onboarding_status
		return None