from sqlalchemy import Column, Integer, String, ForeignKey, Boolean
from sqlalchemy.orm import relationship
from data.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    householdID = Column(String, unique=True, index=True, nullable=False)
    pin = Column(String, nullable=False)
    firstName = Column(String, nullable=False)
    lastName = Column(String, nullable=False)
    Email = Column(String, unique=True, index=True, nullable=False)
    householdType = Column(String, nullable=False)
    HouseholdLocation = Column(String, unique=True, nullable=False)
    vulnerabilityFlag = Column(String, nullable=True)
    wallets = relationship("Wallet", back_populates="household", cascade="all, delete-orphan")


class Admin(Base):
    __tablename__ = "admins"
 
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    role = Column(String, nullable=False, default="admin")


class Wallet(Base):
	__tablename__ = "wallets"

	id = Column(Integer, primary_key=True, index=True)
	household_id = Column(String, ForeignKey("users.householdID", ondelete="CASCADE"), nullable=False, index=True)
	wallet_address = Column(String, unique=True, index=True, nullable=False)
	signature = Column(String, nullable=False)
	household = relationship("User", back_populates="wallets")


class OnboardingStatus(Base):
	__tablename__ = "onboarding_status"

	id = Column(Integer, primary_key=True, index=True)
	household_id = Column(String, ForeignKey("users.householdID", ondelete="CASCADE"), unique=True, nullable=False)
	is_onboarded = Column(Boolean, default=False)
	onboarding_at = Column(String, nullable=True)
	household = relationship("User", backref="onboarding_status")

