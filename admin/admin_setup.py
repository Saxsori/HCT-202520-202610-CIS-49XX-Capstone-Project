# admin_setup.py
import hashlib
import os
from database import SessionLocal
from models import Admin

def hash_value(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()

def create_admin_if_missing():
    db = SessionLocal()
    try:
        # Check if any admin already exists
        if db.query(Admin).first():
            print("Admin user already exists - skipping creation.")
            return

        # Read credentials from environment variables
        username = os.getenv("ADMIN_USERNAME", "admin")
        password = os.getenv("ADMIN_PASSWORD")
        if not password:
            raise RuntimeError(
                "No admin user exists and ADMIN_PASSWORD environment variable is not set."
            )

        # Optionally enforce password length
        if len(password) < 8:
            raise RuntimeError("Admin password must be at least 8 characters.")

        # Create the admin user
        db.add(Admin(
            username=username,
            hashed_password=hash_value(password),
            role="admin"
        ))
        db.commit()
        print(f"Created admin user '{username}' (password from env).")
    finally:
        db.close()