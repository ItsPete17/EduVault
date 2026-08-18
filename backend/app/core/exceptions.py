class DuplicateEmailError(Exception):
    """Raised when an account already uses a normalized email address."""


class NotFoundError(Exception):
    """Raised when an application entity cannot be found or viewed."""


class ConflictError(Exception):
    """Raised when a requested change conflicts with existing data or state."""


class ForbiddenError(Exception):
    """Raised when an authenticated user cannot act on an entity."""


class FileValidationError(Exception):
    """Raised when an uploaded file violates the attachment policy."""


class FileTooLargeError(FileValidationError):
    """Raised after a streamed upload crosses the configured byte limit."""


class StorageOperationError(Exception):
    """Raised when private storage cannot complete an operation safely."""


class ResourceFilePersistenceError(Exception):
    """Raised when attachment metadata cannot be committed atomically."""


class ReviewValidationError(Exception):
    """Raised when an allowlisted review request lacks required decision data."""


class ReviewPersistenceError(Exception):
    """Raised when a decision and its immutable audit row cannot commit together."""


class DownloadHistoryPersistenceError(Exception):
    """Raised when an authorized transfer event cannot be recorded safely."""


class EngagementPersistenceError(Exception):
    """Raised when saved-resource or view-history persistence fails safely."""
