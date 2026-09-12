from app.core.enums import ResourceStatus, UserRole
from app.core.exceptions import ConflictError, ForbiddenError, NotFoundError
from app.models.resource import Resource
from app.models.user import User
from app.repositories.catalog import CatalogRepository
from app.repositories.resource import ResourceRepository
from app.schemas.resource import ResourceCreate, ResourceListQuery, ResourceUpdate
from app.services.resource_access import can_access_resource, require_course_resource_mutation


class ResourceService:
    def __init__(self, resources: ResourceRepository, catalog: CatalogRepository) -> None:
        self.resources = resources
        self.catalog = catalog

    def list_public(self, query: ResourceListQuery, viewer: User | None = None) -> tuple[list[Resource], int]:
        return self.resources.list_resources(query, public_only=True, viewer=viewer)

    def list_mine(self, user: User, query: ResourceListQuery) -> tuple[list[Resource], int]:
        return self.resources.list_resources(query, uploader_id=user.id)

    def list_all(self, query: ResourceListQuery) -> tuple[list[Resource], int]:
        return self.resources.list_resources(query)

    def get_visible(self, resource_id: int, viewer: User | None) -> Resource:
        resource = self._get(resource_id)
        if can_access_resource(resource, viewer):
            return resource
        raise NotFoundError("Resource not found")

    def create(self, user: User, data: ResourceCreate) -> Resource:
        self._validate_catalog(data.category_id, data.subject_id)
        resource = Resource(
            title=data.title,
            description=data.description,
            visibility=data.visibility,
            category_id=data.category_id,
            subject_id=data.subject_id,
            uploader_id=user.id,
            status=ResourceStatus.PENDING,
            approved_by=None,
            approved_at=None,
            rejection_reason=None,
        )
        if data.visibility == "course":
            self.resources.set_audience(resource, user, data.visibility, data.course_ids)
        return self.resources.create(resource)

    def update(self, user: User, resource_id: int, data: ResourceUpdate) -> Resource:
        resource = self._get(resource_id, lock=True)
        self._require_owner_or_admin(user, resource)
        require_course_resource_mutation(resource, user)
        if resource.status == ResourceStatus.ARCHIVED and user.role != UserRole.ADMIN:
            raise ConflictError("Archived resources cannot be edited or restored by lecturers")

        values = data.model_dump(exclude_unset=True)
        audience_changed = False
        if "visibility" in values or "course_ids" in values:
            audience_changed = self.resources.set_audience(
                resource, user, values.pop("visibility", resource.visibility or "public"),
                values.pop("course_ids", None),
            )
        category_id = values.get("category_id", resource.category_id)
        subject_id = values.get("subject_id", resource.subject_id)
        self._validate_catalog(category_id, subject_id)

        changed = audience_changed or any(getattr(resource, key) != value for key, value in values.items())
        for key, value in values.items():
            setattr(resource, key, value)

        if changed and resource.status != ResourceStatus.ARCHIVED:
            if resource.status in {ResourceStatus.REJECTED, ResourceStatus.APPROVED}:
                resource.status = ResourceStatus.PENDING
            resource.rejection_reason = None
            resource.approved_by = None
            resource.approved_at = None
        return self.resources.save(resource)

    def archive(self, user: User, resource_id: int) -> Resource:
        resource = self._get(resource_id, lock=True)
        self._require_owner_or_admin(user, resource)
        require_course_resource_mutation(resource, user)
        resource.status = ResourceStatus.ARCHIVED
        return self.resources.save(resource)

    def _get(self, resource_id: int, *, lock=False) -> Resource:
        resource = self.resources.get_by_id(resource_id, lock=lock)
        if resource is None:
            raise NotFoundError("Resource not found")
        return resource

    def _validate_catalog(self, category_id: int, subject_id: int) -> None:
        if self.catalog.get_category(category_id) is None:
            raise NotFoundError("Category not found")
        if self.catalog.get_subject(subject_id) is None:
            raise NotFoundError("Subject not found")

    @staticmethod
    def _require_owner_or_admin(user: User, resource: Resource) -> None:
        if user.role == UserRole.ADMIN:
            return
        if user.role != UserRole.LECTURER or resource.uploader_id != user.id:
            raise ForbiddenError("You do not have permission to modify this resource")
