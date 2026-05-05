#!/usr/bin/env python3
import hashlib, getpass, sys
from database import SessionLocal, engine
import models

models.Base.metadata.create_all(bind=engine)

def hash_value(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()

def main():
    print("\n── GridShare: Create Admin User ──\n")

    username = input("Username: ").strip()
    if not username:
        print("Error: username cannot be empty."); sys.exit(1)

    password = getpass.getpass("Password: ")
    confirm  = getpass.getpass("Confirm password: ")
    if password != confirm:
        print("Error: passwords do not match."); sys.exit(1)
    if len(password) < 8:
        print("Error: password must be at least 8 characters."); sys.exit(1)

    db = SessionLocal()
    try:
        if db.query(models.Admin).filter(models.Admin.username == username).first():
            print(f"Error: username '{username}' already exists."); sys.exit(1)

        db.add(models.Admin(
            username=username,
            hashed_password=hash_value(password),
            role="admin"
        ))
        db.commit()
        print(f"\n✓ Admin '{username}' created successfully.\n")
    finally:
        db.close()

if __name__ == "__main__":
    main()