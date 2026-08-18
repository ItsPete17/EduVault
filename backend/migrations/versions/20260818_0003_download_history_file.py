"""Link download history to the requested attachment.

Revision ID: 20260818_0003
Revises: 20260818_0002
Create Date: 2026-08-18
"""
from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "20260818_0003"
down_revision: str | None = "20260818_0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "download_history",
        sa.Column("resource_file_id", sa.Integer(), nullable=True),
    )
    op.create_foreign_key(
        "fk_download_history_resource_file_id_resource_files",
        "download_history",
        "resource_files",
        ["resource_file_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        "ix_download_history_resource_file_id",
        "download_history",
        ["resource_file_id"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_download_history_resource_file_id",
        table_name="download_history",
    )
    op.drop_constraint(
        "fk_download_history_resource_file_id_resource_files",
        "download_history",
        type_="foreignkey",
    )
    op.drop_column("download_history", "resource_file_id")
