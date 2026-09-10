"""Add download-time snapshots without reconstructing unknown legacy metadata.

Revision ID: 20260911_0006
Revises: 20260819_0005
"""
from alembic import op
import sqlalchemy as sa

revision = "20260911_0006"
down_revision = "20260819_0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Current metadata cannot establish what an earlier user actually saw.
    for name, length in (
        ("resource_title_snapshot", 220), ("category_name_snapshot", 100),
        ("subject_name_snapshot", 150), ("subject_code_snapshot", 30),
        ("original_filename_snapshot", 255), ("extension_snapshot", 30),
    ):
        op.add_column("download_history", sa.Column(name, sa.String(length), nullable=True))
    op.add_column("download_history", sa.Column("file_size_snapshot", sa.BigInteger(), nullable=True))


def downgrade() -> None:
    # Events survive downgrade, but the new snapshot values necessarily do not.
    for name in (
        "file_size_snapshot", "extension_snapshot", "original_filename_snapshot",
        "subject_code_snapshot", "subject_name_snapshot", "category_name_snapshot",
        "resource_title_snapshot",
    ):
        op.drop_column("download_history", name)
