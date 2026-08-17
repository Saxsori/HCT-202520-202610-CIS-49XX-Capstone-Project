from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
 
def hash_value(value: str) -> str:
    return PasswordHasher().hash(value)
