from pydantic import BaseModel

class OnboardingStatusCreate(BaseModel):
	householdId: str
	isOnboarded: bool
	onboardingAt: str | None = None

	class Config:
		orm_mode = True