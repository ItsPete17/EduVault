import asyncio
from datetime import datetime, timedelta
import json
import logging
import re
import time
from zoneinfo import ZoneInfo
from fastapi import HTTPException
from sqlalchemy import select
from app.core.config import settings
from app.core.enums import UserRole
from app.core.rate_limit import rate_limiter
from app.models.resource import Resource
from app.repositories.assistant import AssistantRepository
from app.repositories.course import CourseRepository
from app.schemas.assistant import AssistantResponse, AssistantSource, AssistantFact, Intent
from app.services.course import CourseService
from app.services.schedule import ScheduleService
from app.services.resource_access import resource_access_condition

logger = logging.getLogger(__name__)
STUDENT_SUGGESTIONS = [
    ("today_classes", "Do I have class today?"), ("tomorrow_classes", "What classes do I have tomorrow?"),
    ("next_class", "What is my next class?"), ("recent_resources", "What was uploaded this week?"),
    ("unviewed_resources", "What haven't I viewed yet?"), ("undownloaded_resources", "What haven't I downloaded yet?"),
    ("latest_announcements", "Show my latest announcements."), ("study_recommendations", "What should I study next?"),
    ("recent_question_replies", "Which of my questions received lecturer replies?"), ("saved_resources", "Show my saved resources.")]
LECTURER_SUGGESTIONS = [("today_classes", "What classes do I teach today?"),
    ("course_engagement", "Which class has the lowest resource engagement?"),
    ("low_view_resources", "Which resources have low view rates?"),
    ("low_download_resources", "Which resources have low download rates?"),
    ("unanswered_questions", "What questions are still unanswered?"),
    ("question_summary", "Summarize recent questions from my class.")]


def suggestions(user):
    return [{"intent": intent, "question": question} for intent, question in
            (STUDENT_SUGGESTIONS if user.role == UserRole.STUDENT else LECTURER_SUGGESTIONS)]


def infer_intent(question):
    text = question.casefold().replace("’", "'")
    text = re.sub(r"\bi\b\s*", "", text)
    for needle, intent in [("unanswered", "unanswered_questions"), ("lowest", "course_engagement"),
        ("low view", "low_view_resources"), ("low download", "low_download_resources"),
        ("study next", "study_recommendations"), ("haven't viewed", "unviewed_resources"),
        ("not viewed", "unviewed_resources"), ("haven't downloaded", "undownloaded_resources"),
        ("not downloaded", "undownloaded_resources"), ("saved", "saved_resources"),
        ("announcement", "latest_announcements"), ("replies", "recent_question_replies"),
        ("tomorrow", "tomorrow_classes"), ("today", "today_classes"), ("next class", "next_class"),
        ("uploaded", "recent_resources"), ("what's new", "recent_resources")]:
        if needle in text:
            return Intent(intent)
    if "summar" in text and "question" in text:
        return Intent.QUESTION_SUMMARY
    return Intent.GROUNDED


def enforce_learning_limit(user_id, scope, requests):
    if settings.rate_limit_enabled:
        retry = rate_limiter.retry_after(scope, str(user_id), requests=requests,
            window_seconds=settings.ai_rate_limit_window_seconds)
        if retry:
            raise HTTPException(429, "Too many requests. Please try again later.", headers={"Retry-After": str(retry)})


class AssistantService:
    def __init__(self, db, provider):
        self.db, self.provider = db, provider
        self.courses = CourseService(CourseRepository(db))

    async def query(self, user, query):
        if query.course_id:
            self.courses.require(user, query.course_id)
        if query.resource_id and not self.db.scalar(select(Resource.id).where(Resource.id == query.resource_id,
            resource_access_condition(user, approved_only=True))):
            raise HTTPException(404, "Resource not found")
        intent = query.intent or infer_intent(query.question)
        if intent in {Intent.COURSE_ENGAGEMENT, Intent.LOW_VIEW_RESOURCES, Intent.LOW_DOWNLOAD_RESOURCES,
                      Intent.UNANSWERED_QUESTIONS, Intent.QUESTION_SUMMARY} and user.role == UserRole.STUDENT:
            raise HTTPException(403, "Teaching insights are restricted to instructors and administrators.")
        generated = intent in {Intent.GROUNDED, Intent.QUESTION_SUMMARY}
        enforce_learning_limit(user.id, "assistant-generation" if generated else "assistant-structured",
            settings.ai_rate_limit_requests if generated else 120)
        repo = AssistantRepository(self.db, user, query)
        if generated:
            return await self.generate(repo, query, intent)
        facts = []
        answer = "Current EduVault information. Results are limited to 12 items."
        if intent in {Intent.TODAY_CLASSES, Intent.TOMORROW_CLASSES, Intent.NEXT_CLASS}:
            now = datetime.now(ZoneInfo(settings.app_timezone))
            start = now.date() + timedelta(days=1 if intent == Intent.TOMORROW_CLASSES else 0)
            sessions = ScheduleService(self.courses).upcoming(user, start_date=start,
                days=31 if intent == Intent.NEXT_CLASS else 1, course_id=query.course_id, active_only=True, limit=16000)
            if intent == Intent.NEXT_CLASS:
                sessions = [s for s in sessions if s.status != "cancelled" and s.starts_at >= now][:1]
            facts = [AssistantFact(title=s.course_title,
                detail=f"{s.date} {s.starts_at:%H:%M}–{s.ends_at:%H:%M} · {s.location} · {s.status} · {s.timezone}" + (f" · {s.note}" if s.note else ""),
                url=f"/classes/{s.course_id}?tab=schedule") for s in sessions[:12]]
            answer = "Your class schedule, including recorded changes and cancellations." if facts else "No classes found in this schedule window."
        elif intent == Intent.LATEST_ANNOUNCEMENTS:
            facts = [AssistantFact(title=r["title"], detail=r["body"], url=f"/classes/{r['course_id']}?tab=announcements") for r in repo.announcements()]
        elif intent in {Intent.RECENT_QUESTION_REPLIES, Intent.UNANSWERED_QUESTIONS}:
            facts = [AssistantFact(title=r["title"], detail="Lecturer/Admin reply available" if intent == Intent.RECENT_QUESTION_REPLIES else "Open question with no visible replies",
                url=self.question_url(r)) for r in repo.questions(intent)]
        elif intent in {Intent.COURSE_ENGAGEMENT, Intent.LOW_VIEW_RESOURCES, Intent.LOW_DOWNLOAD_RESOURCES}:
            for r in repo.engagement(intent):
                if intent == Intent.COURSE_ENGAGEMENT:
                    detail = f"{r['rate']:.0%} resource/student view coverage across {r['resources']} approved resources" if r['rate'] is not None else "No active students; rate unavailable"
                    facts.append(AssistantFact(title=r['course_title'], detail=detail, url=f"/classes/{r['course_id']}?tab=analytics"))
                else:
                    facts.append(AssistantFact(title=r['title'], detail=f"{r['course_title']} · viewed {r['viewers']}/{r['students']} · downloaded {r['downloaders']}/{r['students']}", url=f"/resources/{r['resource_id']}"))
            answer = "Current active Student cohort; distinct students, not event totals. Engagement is not proof of learning."
        else:
            for r in repo.resources(intent, limit=5 if intent == Intent.STUDY_RECOMMENDATIONS else 12):
                detail = "Approved learning material"
                reason = None
                if intent == Intent.STUDY_RECOMMENDATIONS:
                    reason = "UNVIEWED_RESOURCE" if not r["viewed"] else "RECENT_RESOURCE"
                    detail = "Not yet opened in EduVault; newest eligible materials are shown first." if not r["viewed"] else "Recently approved material to revisit."
                    detail += f" Approved {r['approved_at']:%Y-%m-%d}."
                    detail += f" Class: {r['course_title']}." if r["course_title"] else " Public catalog material."
                elif intent == Intent.UNDOWNLOADED_RESOURCES:
                    detail = "No explicit download recorded for any file in this resource. This does not imply you have not studied it."
                facts.append(AssistantFact(title=r["title"], detail=detail, reason_code=reason, url=f"/resources/{r['id']}"))
        if not facts and intent not in {Intent.TODAY_CLASSES, Intent.TOMORROW_CLASSES, Intent.NEXT_CLASS}:
            answer = "No matching information in your currently accessible scope."
        return AssistantResponse(response_type="structured", answer=answer, facts=facts)

    @staticmethod
    def question_url(row):
        return f"/resources/{row['resource_id']}" + (f"?courseId={row['course_id']}" if row['course_id'] else "")

    async def generate(self, repo, query, intent):
        sources, context = [], []
        if intent == Intent.QUESTION_SUMMARY:
            for row in repo.questions(intent):
                sources.append(AssistantSource(resource_id=row["resource_id"], course_id=row["course_id"],
                    title=row["title"], locator="Question", url=self.question_url(row)))
                context.append(row["title"] + "\n" + row["body"])
        else:
            # Lexical OR of bounded terms; no SQL or query syntax from the model.
            words = re.findall(r"[^\W_]+", query.question.casefold(), flags=re.UNICODE)
            stops = {"explain", "summarize", "this", "the", "from", "my", "based", "on", "what", "does", "say", "about", "lecture", "notes", "please"}
            terms = " OR ".join('"' + w + '"' for w in words if w not in stops)[:1000]
            overview = bool(query.resource_id and (not terms or re.search(r"summari[sz]e|main point", query.question, re.I)))
            for row in repo.chunks(terms, settings.ai_top_k_resource_chunks, overview=overview):
                sources.append(AssistantSource(resource_id=row["resource_id"], file_id=row["file_id"], title=row["title"],
                    filename=row["original_filename"], locator=row["source_locator"], url=f"/resources/{row['resource_id']}", excerpt=row["text"][:300]))
                context.append(row["text"])
        # Build JSON incrementally with the serialized size included in the budget.
        bounded, selected = [], []
        for source, text in zip(sources, context):
            item = {"source": len(bounded) + 1, "title": source.title, "locator": source.locator, "text": text}
            if len(json.dumps(bounded + [item], ensure_ascii=False)) > settings.ai_max_context_chars:
                break
            bounded.append(item); selected.append(source)
        if not bounded:
            return AssistantResponse(response_type="search_results", answer="I couldn't find relevant text in your accessible materials. Try a specific topic or ask your lecturer to index the attachment. No general explanation was generated.")
        if not self.provider.configured:
            return AssistantResponse(response_type="search_results", answer="AI-generated answers are not configured in this environment. These accessible sources may help.", sources=selected)
        started = time.monotonic()
        category = "success"
        try:
            answer = await asyncio.wait_for(self.provider.generate(question=query.question,
                context=json.dumps(bounded, ensure_ascii=False)), timeout=settings.ai_request_timeout_seconds)
            if not isinstance(answer, str) or not answer.strip():
                raise ValueError("Invalid answer")
            answer = answer[:settings.ai_max_output_tokens * 8]
            if settings.ai_api_key and settings.ai_api_key in answer:
                raise ValueError("Unsafe provider answer")
            return AssistantResponse(response_type="generated", answer=answer, sources=selected, provider_used=True,
                follow_ups=["Explain this more simply.", "Summarize the main idea."])
        except Exception:
            category = "unavailable"
            return AssistantResponse(response_type="unavailable", answer="The explanation service is temporarily unavailable. Your accessible sources are still available.", sources=selected)
        finally:
            logger.info("Assistant generation completed", extra={"event": "assistant_generation", "provider": self.provider.name,
                "duration_ms": round((time.monotonic() - started) * 1000), "category": category, "chunk_count": len(bounded)})
