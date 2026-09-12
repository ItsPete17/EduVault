"""Schema and process-local abuse limits, without a database."""
import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from starlette.requests import Request
from app.core.config import settings
from app.core.rate_limit import enforce_join_rate_limit, enforce_question_rate_limit, rate_limiter
from app.schemas.course import CourseInput, CourseUpdate, JoinCourse, TermInput
from app.schemas.teaching import AnnouncementInput, OverrideInput, QuestionInput, QuestionModeration, ReplyInput, ScheduleInput


@pytest.mark.parametrize("model,data", [
    (TermInput, dict(name='Fall', code='F26', start_date='2026-12-01', end_date='2026-09-01')),
    (TermInput, dict(name='Fall', code='F26', start_date='2026-09-01', end_date='2026-09-01')),
    (TermInput, dict(name='Fall', code='F26', start_date='2026-09-01', end_date='2026-12-01', is_active='false')),
    (CourseInput, dict(subject_id=1, academic_term_id=1, code='DB', section='A', title='Class', created_by=999)),
    (CourseInput, dict(subject_id=1, academic_term_id=1, code='DB', section='A', title='Class', enrollment_mode='everyone')),
    (CourseUpdate, {}), (CourseUpdate, {'status': None}), (CourseUpdate, {'join_code': 'GUESSABLE'}),
    (QuestionInput, {'title': '   ', 'body': 'Valid body'}),
    (QuestionInput, {'title': 'Valid title', 'body': 'Body', 'author_id': 999}),
    (QuestionInput, {'title': 'Valid title', 'body': 'Body', 'course_id': -1}),
    (QuestionModeration, {}), (QuestionModeration, {'is_hidden': None}),
    (QuestionModeration, {'is_pinned': 'false'}), (QuestionModeration, {'status': 'approved'}),
    (ReplyInput, {'body': ' '}), (ReplyInput, {'body': 'x' * 5001}),
    (AnnouncementInput, {'title': 'Title', 'body': 'Body', 'is_pinned': 'true'}),
    (OverrideInput, {'date': '2026-09-14', 'status': 'changed'}),
    (OverrideInput, {'date': '2026-09-14', 'status': 'changed', 'replacement_start_time': '08:00'}),
    (OverrideInput, {'date': '2026-09-14', 'status': 'changed', 'replacement_start_time': '10:00', 'replacement_end_time': '09:00'}),
])
def test_course_input_rejects_invalid_or_server_owned_fields(model, data):
    with pytest.raises(ValidationError):
        model.model_validate(data)


@pytest.mark.parametrize("change", [dict(day_of_week=7), dict(start_time='10:00'), dict(end_time='07:00'),
                                   dict(start_time='08:00+07:00'), dict(effective_end_date='2026-08-01')])
def test_schedule_range_validation(change):
    with pytest.raises(ValidationError):
        ScheduleInput.model_validate(dict(day_of_week=0, start_time='08:00', end_time='10:00', location='A203',
            effective_start_date='2026-09-01', effective_end_date='2026-12-31') | change)


def test_join_code_normalization():
    assert JoinCourse(join_code='  aabb-ccdd-eeff  ').join_code == 'AABBCCDDEEFF'


def test_institutional_timezone_configuration(monkeypatch):
    from app.core.config import Settings
    monkeypatch.delenv('APP_TIMEZONE', raising=False)
    with pytest.raises(ValidationError):
        Settings(_env_file=None, app_timezone='Not/AZone')
    with pytest.raises(ValidationError):
        Settings(_env_file=None, app_env='production', secret_key='not-a-real-secret-for-configuration-test')
    configured = Settings(_env_file=None, app_env='production', secret_key='not-a-real-secret-for-configuration-test', app_timezone='Asia/Ho_Chi_Minh')
    assert configured.app_timezone == 'Asia/Ho_Chi_Minh'


@pytest.mark.parametrize("enforce,setting", [(enforce_join_rate_limit, 'join_rate_limit_requests'),
                                           (enforce_question_rate_limit, 'question_rate_limit_requests')])
def test_course_posting_rate_limits(enforce, setting, monkeypatch):
    monkeypatch.setattr(settings, 'rate_limit_enabled', True)
    monkeypatch.setattr(settings, setting, 2)
    rate_limiter.clear()
    request = Request({'type': 'http', 'method': 'POST', 'path': '/api/v1/courses/join', 'headers': [], 'client': ('127.0.0.7', 1234)})
    try:
        enforce(request); enforce(request)
        with pytest.raises(HTTPException) as caught:
            enforce(request)
        assert caught.value.status_code == 429 and int(caught.value.headers['Retry-After']) >= 1
    finally:
        rate_limiter.clear()
