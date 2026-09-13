"""Secure video progress and authorized text retrieval. No existing rows are rewritten."""
from alembic import op
import sqlalchemy as sa

revision = "20260913_0009"
down_revision = "20260912_0008"
branch_labels = None
depends_on = None

# Frozen DDL: do not import evolving models into migration history.
SCHEMA_SQL = (
    "\nCREATE TABLE media_progress (\n\tid SERIAL NOT NULL, \n\tuser_id INTEGER NOT NULL, \n\tresource_file_id INTEGER NOT NULL, \n\tfirst_started_at TIMESTAMP WITH TIME ZONE NOT NULL, \n\tlast_position_seconds FLOAT NOT NULL, \n\tmax_position_seconds FLOAT NOT NULL, \n\tduration_seconds FLOAT, \n\tlast_watched_at TIMESTAMP WITH TIME ZONE NOT NULL, \n\tcompleted_at TIMESTAMP WITH TIME ZONE, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tupdated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tCONSTRAINT pk_media_progress PRIMARY KEY (id), \n\tCONSTRAINT uq_media_progress_user_file UNIQUE (user_id, resource_file_id), \n\tCONSTRAINT ck_media_progress_media_positions CHECK (last_position_seconds >= 0 AND max_position_seconds >= last_position_seconds AND max_position_seconds <= 86400), \n\tCONSTRAINT ck_media_progress_media_duration CHECK (duration_seconds IS NULL OR (duration_seconds > 0 AND duration_seconds <= 86400)), \n\tCONSTRAINT fk_media_progress_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, \n\tCONSTRAINT fk_media_progress_resource_file_id_resource_files FOREIGN KEY(resource_file_id) REFERENCES resource_files (id) ON DELETE CASCADE\n)\n\n",
    "CREATE INDEX ix_media_progress_resource_file_id ON media_progress (resource_file_id)",
    "\nCREATE TABLE resource_knowledge_documents (\n\tid SERIAL NOT NULL, \n\tresource_file_id INTEGER NOT NULL, \n\tstatus VARCHAR(20) NOT NULL, \n\textracted_at TIMESTAMP WITH TIME ZONE, \n\textractor_version VARCHAR(30) NOT NULL, \n\terror_summary VARCHAR(180), \n\tcontent_hash VARCHAR(64), \n\tcharacter_count INTEGER DEFAULT '0' NOT NULL, \n\tchunk_count INTEGER DEFAULT '0' NOT NULL, \n\tCONSTRAINT pk_resource_knowledge_documents PRIMARY KEY (id), \n\tCONSTRAINT ck_resource_knowledge_documents_knowledge_status CHECK (status IN ('pending','ready','failed','not_supported')), \n\tCONSTRAINT uq_resource_knowledge_documents_resource_file_id UNIQUE (resource_file_id), \n\tCONSTRAINT fk_resource_knowledge_documents_resource_file_id_resource_files FOREIGN KEY(resource_file_id) REFERENCES resource_files (id) ON DELETE CASCADE\n)\n\n",
    "\nCREATE TABLE resource_knowledge_chunks (\n\tid SERIAL NOT NULL, \n\tknowledge_document_id INTEGER NOT NULL, \n\tchunk_index INTEGER NOT NULL, \n\ttext TEXT NOT NULL, \n\tsource_locator VARCHAR(100) NOT NULL, \n\tsearch_vector TSVECTOR GENERATED ALWAYS AS (to_tsvector('simple'::regconfig, text)) STORED NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tCONSTRAINT pk_resource_knowledge_chunks PRIMARY KEY (id), \n\tCONSTRAINT uq_knowledge_chunk_order UNIQUE (knowledge_document_id, chunk_index), \n\tCONSTRAINT fk_resource_knowledge_chunks_knowledge_document_id_reso_5344 FOREIGN KEY(knowledge_document_id) REFERENCES resource_knowledge_documents (id) ON DELETE CASCADE\n)\n\n",
    "CREATE INDEX ix_knowledge_chunks_search ON resource_knowledge_chunks USING gin (search_vector)",
)


SCHEMA_SQL += (
    "\nCREATE TABLE assistant_exchanges (\n\tid SERIAL NOT NULL, \n\tuser_id INTEGER NOT NULL, \n\tquestion VARCHAR(2000) NOT NULL, \n\tresponse JSONB NOT NULL, \n\tcreated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL, \n\tCONSTRAINT pk_assistant_exchanges PRIMARY KEY (id), \n\tCONSTRAINT fk_assistant_exchanges_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE\n)\n\n",
    "CREATE INDEX ix_assistant_exchanges_user_created ON assistant_exchanges (user_id, created_at)",
)


def upgrade():
    for statement in SCHEMA_SQL:
        op.execute(statement)


def downgrade():
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM assistant_exchanges)")):
        raise RuntimeError("Cannot discard saved assistant answers. Restore a reviewed backup instead.")
    if op.get_bind().scalar(sa.text("SELECT EXISTS (SELECT 1 FROM media_progress)")):
        raise RuntimeError("Cannot discard playback history. Restore a reviewed backup instead.")
    op.drop_table("resource_knowledge_chunks")
    op.drop_table("assistant_exchanges")
    op.drop_table("resource_knowledge_documents")
    op.drop_table("media_progress")
