class UserService:
    def __init__(self, repo: UserRepository):
        self.repo = repo

    def register(self, data: schemas.UserCreate) -> models.User:
        if self.repo.get_by_email(data.Email):
            raise ValueError("Email already registered")
        if self.repo.get_by_location(data.HouseholdLocation):
            raise ValueError("Household location already registered")

        hid, pin = self._generate_credentials()
        user = models.User(
            householdID=hash_value(hid),
            pin=hash_value(pin),
            firstName=data.firstName,
            lastName=data.lastName,
            Email=data.Email,
            householdType=data.householdType,
            HouseholdLocation=data.HouseholdLocation,
            vulnerabilityFlag=data.vulnerabilityFlag,
        )
        saved = self.repo.save(user)
        deploy_household_sim(hid, saved.householdType)   # infra trigger, arguably fine here
        return saved, hid, pin   # plaintext hid/pin only returned once, at creation

    def _generate_credentials(self):
        while True:
            hid = "HH-" + "".join(random.choices(string.digits, k=4))
            if not self.repo.get_by_hashed_id(hash_value(hid)):
                return hid, "".join(random.choices(string.digits, k=4))
