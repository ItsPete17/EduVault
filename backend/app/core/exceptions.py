class DuplicateEmailError(Exception):
    """Raised when an account already uses a normalized email address."""


class NotFoundError(Exception):
    """Raised when an application entity cannot be found or viewed."""


class ConflictError(Exception):
    """Raised when a requested change conflicts with existing data or state."""


class ForbiddenError(Exception):
    """Raised when an authenticated user cannot act on an entity."""
