class UserRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_by_email(self, email): 
        return self.db.query(models.User).filter(models.User.Email == email).first()

    def get_by_location(self, location):
        return self.db.query(models.User).filter(models.User.HouseholdLocation == location).first()

    def get_by_hashed_id(self, hashed_id):
        return self.db.query(models.User).filter(models.User.householdID == hashed_id).first()

    def save(self, user: models.User):
        self.db.add(user)
        self.db.commit()
        self.db.refresh(user)
        return user
