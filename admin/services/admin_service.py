import os
from data.database import SessionLocal
from data.models import Admin
from data.repositories.admin_repository import AdminRepository
from core.security import hash_password
from core.config import settings
 
 
def create_admin_entity(username: str, password: str) -> Admin:
    if len(password) < 8:
        raise RuntimeError("Password must be at least 8 characters")
 
    return Admin(
        username=username,
        hashed_password=hash_password(password),
        role="admin"
    )
 
 
def setup_admin(repo: AdminRepository, username: str, password: str):
    if repo.exists():
        print("Admin already exists - skipping.")
        return
 
    admin = create_admin_entity(username, password)
    repo.save(admin)
 
    print(f"Created admin '{username}'")
 
 
def create_admin_if_missing() -> None:
    username = settings.ADMIN_USERNAME
    password = settings.ADMIN_PASSWORD
 
    if not password:
        raise RuntimeError("ADMIN_PASSWORD not set")
 
    db = SessionLocal()
    repo = AdminRepository(db)
 
    try:
        setup_admin(repo, username, password)
    finally:
        db.close()
 
 