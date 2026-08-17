from sqlalchemy import Column, Integer, String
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


class Admin(Base):
    __tablename__ = "admins"
 
    id = Column(Integer, primary_key=True, index=True)
    username = Column(String, unique=True, index=True, nullable=False)
    hashed_password = Column(String, nullable=False)
    role = Column(String, nullable=False, default="admin")