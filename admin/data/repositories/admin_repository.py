from typing import Optional
 
from sqlalchemy.orm import Session
 
import data.models as models
 
class AdminRepository:
    def __init__(self, db: Session):
        self.db = db
       
    def exists(self) -> bool:
        return self.db.query(models.Admin).first() is not None
       
    def get_by_username(self, username: str) -> Optional[models.Admin]:
        return (
            self.db.query(models.Admin)
            .filter(models.Admin.username == username)
            .first()
    )
   
    def save(self, admin: models.Admin) -> models.Admin:
        self.db.add(admin)
        self.db.commit()
        # refresh is necessary to get the auto-generated ID and other defaults from the database
        # without refresh, the returned admin object may not have all fields populated correctly
        # and then when returning it, it may not reflect the actual state in the database
        self.db.refresh(admin)
        return admin
 
 