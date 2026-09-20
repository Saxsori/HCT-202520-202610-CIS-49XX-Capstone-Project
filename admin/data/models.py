from sqlalchemy import Column, Integer, String, DateTime, Boolean, ForeignKey
from sqlalchemy.orm import relationship
import uuid
from datetime import datetime
from data.database import Base


class User(Base):
	__tablename__ = "users"
	
	id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
	household_id = Column(String, unique=True, index=True, nullable=False)
	hashed_password = Column(String, nullable=False)
	first_name = Column(String, nullable=False)
	last_name = Column(String, nullable=False)
	email = Column(String, unique=True, index=True, nullable=False)
	household_type = Column(String, nullable=False)
	household_location = Column(String, nullable=False)
	vulnerability_flag = Column(String, nullable=True)
	created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
	is_active = Column(Boolean, default=True)
	
	wallets = relationship("Wallet", back_populates="household", cascade="all, delete-orphan")
	refresh_token = relationship("RefreshToken", back_populates="user", cascade="all, delete-orphan")


class Admin(Base):
	__tablename__ = "admins"
	id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
	username = Column(String, unique=True, index=True, nullable=False)
	hashed_password = Column(String, nullable=False)
	role = Column(String, nullable=False, default="admin")


class RefreshToken(Base):
	__tablename__ = "refresh_tokens"

	id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
	household_id = Column(String, ForeignKey("users.household_id"), nullable=False)
	token_hash = Column(String, unique=True, nullable=False)
	device_id = Column(String, nullable=False)
	expires_at = Column(DateTime, nullable=False)
	revoked = Column(Boolean, default=False)
	created_at = Column(DateTime, nullable=False, default=datetime.utcnow)	
	
	user = relationship("User", back_populates="refresh_token")



class Wallet(Base):
	__tablename__ = "wallets"

	id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
	household_id = Column(String, ForeignKey("users.household_id", ondelete="CASCADE"), nullable=False, index=True)
	wallet_address = Column(String, unique=True, index=True, nullable=False)
	signature = Column(String, nullable=False)

	household = relationship("User", back_populates="wallets")


class OnboardingStatus(Base):
	__tablename__ = "onboarding_status"

	id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
	household_id = Column(String, ForeignKey("users.household_id", ondelete="CASCADE"), unique=True, nullable=False)
	is_onboarded = Column(Boolean, default=False)
	onboarding_at = Column(String, nullable=True)

	household = relationship("User", backref="onboarding_status")
