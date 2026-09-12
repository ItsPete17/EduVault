import logging
from fastapi import HTTPException
from app.core.enums import UserRole
from app.core.identity_security import utcnow
from app.core.exceptions import ConflictError
from app.models.identity import LecturerAccessRequest
from app.repositories.admin_user import SQLAlchemyAdminUserRepository
from app.services.admin_user import validate_role_change
from app.schemas.course import Page
from app.schemas.identity import LecturerRequestRead

logger = logging.getLogger(__name__)


def request_read(row):
    return LecturerRequestRead(id=row.id, user_id=row.user_id, full_name=row.user.full_name,
        email=row.user.email, reason=row.reason, department=row.department, staff_identifier=row.staff_identifier,
        status=row.status, review_reason=row.review_reason, reviewed_at=row.reviewed_at, created_at=row.created_at)


class LecturerRequestService:
    def __init__(self, repo):
        self.repo = repo

    def list(self, user, query, *, admin=False):
        if admin and user.role != UserRole.ADMIN:
            raise HTTPException(403, "Administrator access required.")
        rows, total = self.repo.requests(query, user_id=None if admin else user.id)
        return Page[LecturerRequestRead].create([request_read(row) for row in rows], query, total)

    def submit(self, user, data):
        user = self.repo.lock_user(user.id)
        if user.role != UserRole.STUDENT:
            raise HTTPException(403, "Only Students may request Lecturer access.")
        if self.repo.pending_request(user.id):
            raise ConflictError("You already have a pending Lecturer request.")
        row = LecturerAccessRequest(user_id=user.id, **data.model_dump(), status="pending")
        self.repo.notify_admins()
        self.repo.save(row)
        return request_read(self.repo.request(row.id))

    def cancel(self, user, request_id):
        self.repo.lock_user(user.id)
        row = self.repo.request(request_id, lock=True)
        if not row or row.user_id != user.id:
            raise HTTPException(404, "Request not found.")
        if row.status != "pending":
            raise ConflictError("Only a pending request may be cancelled.")
        row.status = "cancelled"
        self.repo.save(row)

    def review(self, actor, request_id, data):
        if actor.role != UserRole.ADMIN:
            raise HTTPException(403, "Administrator access required.")
        record = self.repo.request(request_id)
        if not record:
            raise HTTPException(404, "Request not found.")
        user = self.repo.lock_user(record.user_id)
        record = self.repo.request(request_id, lock=True)
        if record.status != "pending":
            raise ConflictError("This request has already been decided.")
        if not user.is_active or user.role != UserRole.STUDENT:
            raise ConflictError("The applicant must still be an active Student.")
        if data.decision == "approved":
            validate_role_change(SQLAlchemyAdminUserRepository(self.repo.db), user, "lecturer")
            user.role = UserRole.LECTURER
        elif not data.reason:
            raise HTTPException(422, "A rejection reason is required.")
        record.status = data.decision
        record.review_reason = data.reason
        record.reviewer_id = actor.id
        record.reviewed_at = utcnow()
        self.repo.notify(user.id, "lecturer_request_" + data.decision)
        self.repo.save(record, user)
        logger.info("Lecturer request reviewed", extra={"event": "lecturer_request_review", "user_id": actor.id, "decision": data.decision})
        return request_read(record)
