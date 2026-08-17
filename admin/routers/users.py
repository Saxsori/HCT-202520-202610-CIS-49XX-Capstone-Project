@router.post("/register", status_code=201)
def register(user: schemas.UserCreate, db: Session = Depends(get_db)):
    service = UserService(UserRepository(db))
    try:
        saved, hid, pin = service.register(user)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    logger.info(f"New user registered: {hid}")
    return saved
