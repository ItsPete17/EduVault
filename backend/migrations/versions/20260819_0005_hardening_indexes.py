"""Add indexes for review, lecturer, and monthly analytics queries.

Revision ID: 20260819_0005
Revises: 20260819_0004
Create Date: 2026-08-19
"""
from collections.abc import Sequence

from alembic import op


revision: str = "20260819_0005"
down_revision: str | None = "20260819_0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_index(
        "ix_resources_status_updated_at",
        "resources",
        ["status", "updated_at"],
    )
    op.create_index(
        "ix_resources_uploader_created_at",
        "resources",
        ["uploader_id", "created_at"],
    )
    op.create_index(
        "ix_download_history_downloaded_at",
        "download_history",
        ["downloaded_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_download_history_downloaded_at", table_name="download_history")
    op.drop_index("ix_resources_uploader_created_at", table_name="resources")
    op.drop_index("ix_resources_status_updated_at", table_name="resources")
