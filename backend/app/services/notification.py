from app.core.exceptions import NotFoundError
from app.repositories.notification import NotificationRepository
from app.schemas.course import Page
from app.schemas.teaching import NotificationRead


class NotificationService:
    def __init__(self, db):
        self.repo = NotificationRepository(db)

    def list(self, user, query, unread_only=False):
        rows, total = self.repo.list_for_user(user.id, query, unread_only)
        allowed = self.repo.accessible_targets(user, [row.id for row in rows])
        items = []
        for row in rows:
            target = None
            if row.id in allowed:
                if row.resource_id:
                    target = f"/resources/{row.resource_id}"
                    if row.course_id:
                        target += f"?courseId={row.course_id}"
                elif row.course_id:
                    target = f"/classes/{row.course_id}"
                elif row.type == "lecturer_request_new" and user.role == "admin":
                    target = "/admin/lecturer-requests"
                elif row.type in {"lecturer_request_approved", "lecturer_request_rejected"}:
                    target = "/settings?tab=lecturer"
                elif row.type in {"email_verified", "password_reset", "password_changed", "sessions_revoked", "google_connected", "google_disconnected"}:
                    target = "/settings?tab=security"
            items.append(NotificationRead(id=row.id, type=row.type, title=row.title, message=row.message,
                         target_url=target, available=target is not None, read_at=row.read_at, created_at=row.created_at))
        return Page[NotificationRead].create(items, query, total)

    def mark(self, user, notification_id=None):
        if not self.repo.mark_read(user.id, notification_id):
            raise NotFoundError("Notification not found")
