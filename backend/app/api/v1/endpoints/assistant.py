import asyncio
from typing import Annotated
from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session
from app.api.dependencies import get_current_user
from app.api.v1.endpoints.media import file_service
from app.db.session import get_db
from app.models.user import User
from app.schemas.assistant import AssistantQuery, AssistantResponse, KnowledgeStatus
from app.services.assistant import AssistantService, suggestions, enforce_learning_limit
from app.services.assistant_provider import get_assistant_provider
from app.services.knowledge import KnowledgeService, SUPPORTED
from app.services.assistant_history import AssistantHistory

router = APIRouter()


@router.get("/assistant/capabilities")
def capabilities(user: Annotated[User, Depends(get_current_user)], provider=Depends(get_assistant_provider)):
    return {"generation_enabled": provider.configured, "suggestions": suggestions(user),
        "history_mode": "recent_twenty", "notice": "Generated explanations may contain mistakes. Check cited materials."}


@router.post("/assistant/query", response_model=AssistantResponse)
def query_assistant(data: AssistantQuery, user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)], provider=Depends(get_assistant_provider)):
    result = asyncio.run(AssistantService(db, provider).query(user, data))
    AssistantHistory(db).record(user, data.question, result)
    return result


@router.get("/assistant/history")
def recent_answers(user: Annotated[User, Depends(get_current_user)], db: Annotated[Session, Depends(get_db)]):
    return AssistantHistory(db).list(user)


@router.delete("/assistant/history/{exchange_id}", status_code=204)
def remove_answer(exchange_id: int, user: Annotated[User, Depends(get_current_user)], db: Annotated[Session, Depends(get_db)]):
    AssistantHistory(db).remove(user, exchange_id)
    return Response(status_code=204)


@router.get("/resources/{resource_id}/files/{file_id}/knowledge", response_model=KnowledgeStatus)
def knowledge_status(resource_id: int, file_id: int, user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)], service=Depends(file_service)):
    resource = service._get_resource(resource_id)
    service._require_mutation_access(resource, user, action="inspect indexing for")
    file = service._get_attachment(resource_id, file_id)
    return KnowledgeService(db, service.storage).status(file_id) or KnowledgeStatus(
        status="pending" if file.extension in SUPPORTED else "not_supported")


@router.post("/resources/{resource_id}/files/{file_id}/knowledge", response_model=KnowledgeStatus)
def reindex(resource_id: int, file_id: int, user: Annotated[User, Depends(get_current_user)],
    db: Annotated[Session, Depends(get_db)], service=Depends(file_service)):
    resource = service._get_resource(resource_id, lock=True)
    service._require_mutation_access(resource, user, action="index files in")
    service._get_attachment(resource_id, file_id)
    enforce_learning_limit(user.id, "knowledge-index", 6)
    return KnowledgeService(db, service.storage).index(resource_id, file_id)
