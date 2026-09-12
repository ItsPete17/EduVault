from app.core.enums import ResourceStatus
from app.core.exceptions import ConflictError, NotFoundError
from app.models.saved_resource import SavedResource
from app.models.user import User
from app.repositories.resource import ResourceRepository
from app.repositories.saved_resource import SavedResourceRepository
from app.schemas.engagement import EngagementQuery
from app.services.resource_access import can_access_resource


class SavedResourceService:
    def __init__(
        self,
        saved_resources: SavedResourceRepository,
        resources: ResourceRepository,
    ) -> None:
        self.saved_resources = saved_resources
        self.resources = resources

    def save(self, user: User, resource_id: int) -> SavedResource:
        resource = self.resources.get_by_id(resource_id)
        if resource is None or not can_access_resource(resource, user, approved_only=True):
            raise NotFoundError("Resource not found")
        if self.saved_resources.get_for_user(user.id, resource_id) is not None:
            raise ConflictError("This resource is already saved.")
        return self.saved_resources.create(
            SavedResource(
                user_id=user.id,
                resource_id=resource.id,
                user=user,
                resource=resource,
            )
        )

    def remove(self, user: User, resource_id: int) -> None:
        saved = self.saved_resources.get_for_user(user.id, resource_id)
        if saved is None:
            raise NotFoundError("Saved resource not found.")
        self.saved_resources.delete(saved)

    def list_mine(
        self, user: User, query: EngagementQuery
    ) -> tuple[list[SavedResource], int]:
        return self.saved_resources.list_for_user(user.id, query)

    def status(self, user: User, resource_ids: list[int]) -> list[int]:
        unique_ids = sorted(set(resource_ids))
        if len(unique_ids) > 100:
            raise ConflictError("Saved status accepts at most 100 resources.")
        return self.saved_resources.saved_resource_ids(user.id, unique_ids)
