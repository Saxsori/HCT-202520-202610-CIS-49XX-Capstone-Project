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
	household_location = Column(String, unique=True, nullable=False)
	vulnerability_flag = Column(String, nullable=True)
	created_at = Column(DateTime, nullable=False, default=datetime.utcnow)
	is_active = Column(Boolean, default=True)
	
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
