import os
import hashlib
from data.database import SessionLocal
from simulator.data.models import Admin


# ==========================
# Business Layer
# ==========================

def hash_value(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest() 


def create_admin_entity(username: str, password: str) -> Admin:
    if len(password) < 8:
        raise RuntimeError("Password must be at least 8 characters")

    return Admin(
        username=username,
        hashed_password=hash_value(password),
        role="admin"
    )


# ==========================
# Data Layer
# ==========================

class AdminRepository:
    def __init__(self):
        self.db = SessionLocal()

    def exists(self):
        return self.db.query(Admin).first() is not None

    def save(self, admin: Admin):
        self.db.add(admin)
        self.db.commit()

    def close(self):
        self.db.close()


# ==========================
# Application Layer
# ==========================

def setup_admin(repo: AdminRepository, username: str, password: str):
    if repo.exists():
        print("Admin already exists - skipping.")
        return

    admin = create_admin_entity(username, password)
    repo.save(admin)

    print(f"Created admin '{username}'")


def create_admin_if_missing():
   
    username = os.getenv("ADMIN_USERNAME", "admin")
    password = os.getenv("ADMIN_PASSWORD")

    if not password:
        raise RuntimeError("ADMIN_PASSWORD not set")

    repo = AdminRepository()

    try:
        setup_admin(repo, username, password)
    finally:
        repo.close()

    # ==========================
    # Presentation Layer
    # ==========================

def main():
    create_admin_if_missing()


if __name__ == "__main__":
    main()