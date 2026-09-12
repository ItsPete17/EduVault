from datetime import datetime, timezone
from app.core.exceptions import NotFoundError
from app.repositories.course_analytics import CourseAnalyticsRepository
from app.schemas.course import Page
from app.schemas.course_analytics import ResourceEngagementRead, StudentEngagementRead


class CourseAnalyticsService:
    def __init__(self, courses):
        self.courses = courses
        self.repo = CourseAnalyticsRepository(courses.courses.db)

    def metrics(self, user, course_id):
        self.courses.require(user, course_id, manage=True)
        now = datetime.now(timezone.utc)
        return {"denominator": "Current active Student accounts with ACTIVE enrollment in this course",
                "activity_scope": "All recorded activity by those students on currently approved resources associated with this course",
                **self.repo.totals(course_id, now.replace(day=1, hour=0, minute=0, second=0, microsecond=0))}

    def resources(self, user, course_id, query):
        self.courses.require(user, course_id, manage=True)
        denominator = self.repo.active_students(course_id)
        rows, total = self.repo.resources(course_id, query)
        items = [ResourceEngagementRead(resource_id=row[0], title=row[1], active_students=denominator,
                  total_views=row[2], unique_student_viewers=row[3], not_viewed=max(0, denominator - row[3]),
                  total_downloads=row[4], unique_student_downloaders=row[5], not_downloaded=max(0, denominator - row[5]))
                 for row in rows]
        return Page[ResourceEngagementRead].create(items, query, total)

    def students(self, user, course_id, resource_id, query):
        self.courses.require(user, course_id, manage=True)
        if not self.repo.has_resource(course_id, resource_id):
            raise NotFoundError("Course resource not found")
        rows, total = self.repo.students(course_id, resource_id, query)
        return Page[StudentEngagementRead].create(rows, query, total)
