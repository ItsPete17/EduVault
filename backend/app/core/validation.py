MIN_PASSWORD_LENGTH = 8
MAX_PASSWORD_LENGTH = 128


def normalize_email(email: str) -> str:
    """Return the canonical form used for account lookup and uniqueness."""
    return email.strip().casefold()


def validate_password_length(password: str) -> str:
    if not password.strip() or "\x00" in password:
        raise ValueError("Password must be a non-empty passphrase without null characters")
    if len(password) < MIN_PASSWORD_LENGTH:
        raise ValueError(f"Password must be at least {MIN_PASSWORD_LENGTH} characters")
    if len(password) > MAX_PASSWORD_LENGTH:
        raise ValueError(f"Password must be at most {MAX_PASSWORD_LENGTH} characters")
    return password
