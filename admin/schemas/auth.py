from pydantic import BaseModel, EmailStr, Field

class LoginRequest(BaseModel):
	household_id: str
	password: str = Field(..., min_length=6, max_length=8)
	device_id: str | None = None  # Optional device ID for tracking


class RefreshTokenRequest(BaseModel):
	refresh_token: str


class LogoutRequest(BaseModel):
	refresh_token: str


class TokenPair(BaseModel):
	access_token: str
	refresh_token: str
	token_type: str = "bearer"


class UserOut(BaseModel):
	id: int
	household_id: str

	class Config:
		from_attributes = True


class AdminLoginRequest(BaseModel):
    username: str
    password: str