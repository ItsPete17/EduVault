import hashlib
import logging
from sqlalchemy import delete, select
from app.core.config import settings
from app.core.identity_security import utcnow
from app.models.learning import ResourceKnowledgeDocument, ResourceKnowledgeChunk
from app.models.resource import Resource
from app.models.resource_file import ResourceFile
from app.services.document_extraction import bounded_extract

logger = logging.getLogger(__name__)
SUPPORTED = {"pdf", "docx", "pptx"}
VERSION = "text-v1"


class KnowledgeService:
    def __init__(self, db, storage):
        self.db, self.storage = db, storage

    def status(self, file_id):
        row = self.db.scalar(select(ResourceKnowledgeDocument).where(ResourceKnowledgeDocument.resource_file_id == file_id))
        return row

    def index(self, resource_id, file_id):
        # Same resource lock as attachment deletion; chunks never outlive their file.
        self.db.scalar(select(Resource).where(Resource.id == resource_id).with_for_update())
        file = self.db.scalar(select(ResourceFile).where(ResourceFile.id == file_id, ResourceFile.resource_id == resource_id))
        if file is None:
            return None
        row = self.status(file_id) or ResourceKnowledgeDocument(resource_file_id=file_id)
        row.status, row.extractor_version = "pending", VERSION
        row.character_count = row.chunk_count = 0
        row.error_summary = row.content_hash = None
        self.db.add(row)
        self.db.flush()
        self.db.execute(delete(ResourceKnowledgeChunk).where(ResourceKnowledgeChunk.knowledge_document_id == row.id))
        chunks = []
        try:
            if file.extension not in SUPPORTED:
                row.status = "not_supported"
            else:
                maximum = settings.knowledge_max_file_mb * 1024 * 1024
                if file.file_size > maximum or self.storage.get_size(file.storage_path) > maximum:
                    raise ValueError("Index size limit")
                with self.storage.open(file.storage_path) as stream:
                    raw = stream.read(maximum + 1)
                if len(raw) > maximum:
                    raise ValueError("Index size limit")
                chunks = bounded_extract(raw, file.extension, {
                    "pages": settings.knowledge_max_pages, "chars": settings.knowledge_max_chars,
                    "chunks": settings.knowledge_max_chunks, "chunk_chars": settings.knowledge_chunk_chars,
                    "timeout": settings.knowledge_timeout_seconds, "memory_mb": settings.knowledge_worker_memory_mb})
                row.content_hash = hashlib.sha256(raw).hexdigest()
                row.status = "ready" if chunks else "failed"
                if not chunks:
                    row.error_summary = "No extractable text. Image-only documents require OCR, which is not supported."
        except Exception:
            row.status = "failed"
            row.error_summary = "Text extraction unavailable or safety limit exceeded. The attachment remains downloadable."
            logger.warning("Document extraction unavailable", extra={"event": "knowledge_failed", "file_id": file_id})
        for index, (locator, text) in enumerate(chunks):
            self.db.add(ResourceKnowledgeChunk(knowledge_document_id=row.id, chunk_index=index, text=text, source_locator=locator))
        row.character_count = sum(len(text) for _, text in chunks)
        row.chunk_count, row.extracted_at = len(chunks), utcnow()
        self.db.commit()
        return row

    def index_after_upload(self, resource_id, file_id):
        try:
            self.index(resource_id, file_id)
        except Exception:
            # Upload has already committed. Index persistence must not remove it.
            self.db.rollback()
            logger.warning("Attachment saved; index retry needed", extra={"event": "knowledge_retry", "file_id": file_id})
