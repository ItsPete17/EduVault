"""Create the initial EduVault schema.

Revision ID: 20260818_0001
Revises:
Create Date: 2026-08-18
"""
from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "20260818_0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


user_role = postgresql.ENUM("student", "lecturer", "admin", name="user_role", create_type=False)
resource_status = postgresql.ENUM(
    "pending", "approved", "rejected", "archived", name="resource_status", create_type=False
)


def upgrade() -> None:
    bind = op.get_bind()
    user_role.create(bind, checkfirst=True)
    resource_status.create(bind, checkfirst=True)

    op.create_table(
        "categories",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("slug", sa.String(length=120), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.UniqueConstraint("name", name="uq_categories_name"),
    )
    op.create_index("ix_categories_slug", "categories", ["slug"], unique=True)

    op.create_table(
        "subjects",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("name", sa.String(length=150), nullable=False),
        sa.Column("code", sa.String(length=30), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )
    op.create_index("ix_subjects_code", "subjects", ["code"], unique=True)

    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("full_name", sa.String(length=120), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("hashed_password", sa.String(length=255), nullable=False),
        sa.Column("role", user_role, server_default="student", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)
    op.create_index("ix_users_role", "users", ["role"])

    op.create_table(
        "resources",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("title", sa.String(length=220), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("uploader_id", sa.Integer(), nullable=False),
        sa.Column("category_id", sa.Integer(), nullable=False),
        sa.Column("subject_id", sa.Integer(), nullable=False),
        sa.Column("status", resource_status, server_default="pending", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("approved_by", sa.Integer(), nullable=True),
        sa.Column("rejection_reason", sa.Text(), nullable=True),
        sa.ForeignKeyConstraint(["uploader_id"], ["users.id"], ondelete="RESTRICT", name="fk_resources_uploader_id_users"),
        sa.ForeignKeyConstraint(["category_id"], ["categories.id"], ondelete="RESTRICT", name="fk_resources_category_id_categories"),
        sa.ForeignKeyConstraint(["subject_id"], ["subjects.id"], ondelete="RESTRICT", name="fk_resources_subject_id_subjects"),
        sa.ForeignKeyConstraint(["approved_by"], ["users.id"], ondelete="SET NULL", name="fk_resources_approved_by_users"),
    )
    op.create_index("ix_resources_title", "resources", ["title"])
    op.create_index("ix_resources_uploader_id", "resources", ["uploader_id"])
    op.create_index("ix_resources_category_id", "resources", ["category_id"])
    op.create_index("ix_resources_subject_id", "resources", ["subject_id"])
    op.create_index("ix_resources_status", "resources", ["status"])
    op.create_index("ix_resources_approved_by", "resources", ["approved_by"])
    op.create_index("ix_resources_status_created_at", "resources", ["status", "created_at"])

    op.create_table(
        "resource_files",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("resource_id", sa.Integer(), nullable=False),
        sa.Column("original_filename", sa.String(length=255), nullable=False),
        sa.Column("stored_filename", sa.String(length=255), nullable=False),
        sa.Column("storage_path", sa.String(length=500), nullable=False),
        sa.Column("mime_type", sa.String(length=150), nullable=False),
        sa.Column("extension", sa.String(length=30), nullable=False),
        sa.Column("file_size", sa.BigInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("file_size >= 0", name="file_size_non_negative"),
        sa.ForeignKeyConstraint(["resource_id"], ["resources.id"], ondelete="CASCADE", name="fk_resource_files_resource_id_resources"),
        sa.UniqueConstraint("stored_filename", name="uq_resource_files_stored_filename"),
    )
    op.create_index("ix_resource_files_resource_id", "resource_files", ["resource_id"])

    op.create_table(
        "download_history",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("resource_id", sa.Integer(), nullable=False),
        sa.Column("downloaded_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE", name="fk_download_history_user_id_users"),
        sa.ForeignKeyConstraint(["resource_id"], ["resources.id"], ondelete="CASCADE", name="fk_download_history_resource_id_resources"),
    )
    op.create_index("ix_download_history_user_id", "download_history", ["user_id"])
    op.create_index("ix_download_history_resource_id", "download_history", ["resource_id"])
    op.create_index("ix_download_history_user_downloaded", "download_history", ["user_id", "downloaded_at"])


def downgrade() -> None:
    op.drop_table("download_history")
    op.drop_table("resource_files")
    op.drop_table("resources")
    op.drop_table("users")
    op.drop_table("subjects")
    op.drop_table("categories")
    bind = op.get_bind()
    resource_status.drop(bind, checkfirst=True)
    user_role.drop(bind, checkfirst=True)
