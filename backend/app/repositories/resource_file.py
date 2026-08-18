from typing import Protocol

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.core.exceptions import ResourceFilePersistenceError
from app.models.resource import Resource
from app.models.resource_file import ResourceFile


class ResourceFileRepository(Protocol):
    def list_for_resource(self, resource_id: int) -> list[ResourceFile]: ...

    def get_for_resource(self, resource_id: int, file_id: int) -> ResourceFile | None: ...

    def count_for_resource(self, resource_id: int) -> int: ...

    def create(self, attachment: ResourceFile, resource: Resource) -> ResourceFile: ...

    def delete(self, attachment: ResourceFile, resource: Resource) -> None: ...


class SQLAlchemyResourceFileRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def list_for_resource(self, resource_id: int) -> list[ResourceFile]:
        return list(
            self.db.scalars(
                select(ResourceFile)
                .where(ResourceFile.resource_id == resource_id)
                .order_by(ResourceFile.created_at.asc(), ResourceFile.id.asc())
            )
        )

    def get_for_resource(self, resource_id: int, file_id: int) -> ResourceFile | None:
        return self.db.scalar(
            select(ResourceFile).where(
                ResourceFile.id == file_id,
                ResourceFile.resource_id == resource_id,
            )
        )

    def count_for_resource(self, resource_id: int) -> int:
        return self.db.scalar(
            select(func.count(ResourceFile.id)).where(ResourceFile.resource_id == resource_id)
        ) or 0

    def create(self, attachment: ResourceFile, resource: Resource) -> ResourceFile:
        self.db.add(resource)
        self.db.add(attachment)
        try:
            self.db.commit()
        except SQLAlchemyError as exc:
            self.db.rollback()
            raise ResourceFilePersistenceError(
                "Attachment metadata could not be saved."
            ) from exc
        self.db.refresh(attachment)
        return attachment

    def delete(self, attachment: ResourceFile, resource: Resource) -> None:
        self.db.add(resource)
        self.db.delete(attachment)
        try:
            self.db.commit()
        except SQLAlchemyError as exc:
            self.db.rollback()
            raise ResourceFilePersistenceError(
                "Attachment metadata could not be deleted."
            ) from exc
