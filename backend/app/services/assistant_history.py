"""Last twenty self-scoped snapshots; never replay historical context to a provider."""
import copy
import re
from sqlalchemy import delete, select
from fastapi import HTTPException
from app.models.learning import AssistantExchange
from app.models.resource import Resource
from app.models.course import Course
from app.models.user import User
from app.services.resource_access import resource_access_condition, course_access_condition


class AssistantHistory:
    def __init__(self, db): self.db = db

    def record(self, user, question, answer):
        self.db.scalar(select(User.id).where(User.id == user.id).with_for_update())
        row = AssistantExchange(user_id=user.id, question=question, response=answer.model_dump(mode="json"))
        self.db.add(row); self.db.flush()
        retained = select(AssistantExchange.id).where(AssistantExchange.user_id == user.id).order_by(
            AssistantExchange.created_at.desc(), AssistantExchange.id.desc()).limit(20)
        self.db.execute(delete(AssistantExchange).where(AssistantExchange.user_id == user.id, ~AssistantExchange.id.in_(retained)))
        self.db.commit()

    def list(self, user):
        rows = list(self.db.scalars(select(AssistantExchange).where(AssistantExchange.user_id == user.id)
            .order_by(AssistantExchange.created_at.desc(), AssistantExchange.id.desc()).limit(20)))
        responses = [copy.deepcopy(r.response) for r in rows]
        resource_ids, course_ids = set(), set()
        for response in responses:
            for item in response.get("facts", []) + response.get("sources", []):
                url = item.get("url") or ""
                resource = re.match(r"^/resources/(\d+)", url)
                course = re.match(r"^/classes/(\d+)", url) or re.search(r"[?&]courseId=(\d+)", url)
                if resource: resource_ids.add(int(resource[1]))
                if course: course_ids.add(int(course[1]))
        allowed_resources = set(self.db.scalars(select(Resource.id).where(Resource.id.in_(resource_ids), resource_access_condition(user, approved_only=True))))
        allowed_courses = set(self.db.scalars(select(Course.id).where(Course.id.in_(course_ids), course_access_condition(user))))
        for response in responses:
            for item in response.get("facts", []) + response.get("sources", []):
                url = item.get("url") or ""
                resource = re.match(r"^/resources/(\d+)", url)
                course = re.match(r"^/classes/(\d+)", url) or re.search(r"[?&]courseId=(\d+)", url)
                if ((resource and int(resource[1]) not in allowed_resources) or
                    (course and int(course[1]) not in allowed_courses)):
                    item["url"] = None
                # Historical text stays as originally delivered; no live metadata refresh.
        return [{"id": row.id, "question": row.question, "created_at": row.created_at, "response": response}
                for row, response in zip(rows, responses)]

    def remove(self, user, exchange_id):
        result = self.db.execute(delete(AssistantExchange).where(AssistantExchange.id == exchange_id, AssistantExchange.user_id == user.id))
        if not result.rowcount: raise HTTPException(404, "Saved answer not found")
        self.db.commit()
