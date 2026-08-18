"""Add saved resources and authenticated resource view history.

Revision ID: 20260819_0004
Revises: 20260818_0003
Create Date: 2026-08-19
"""
from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "20260819_0004"
down_revision: str | None = "20260818_0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "saved_resources",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("resource_id", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["resource_id"], ["resources.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "user_id",
            "resource_id",
            name="uq_saved_resources_user_resource",
        ),
    )
    op.create_index("ix_saved_resources_resource_id", "saved_resources", ["resource_id"])
    op.create_index("ix_saved_resources_user_id", "saved_resources", ["user_id"])
    op.create_index(
        "ix_saved_resources_user_created",
        "saved_resources",
        ["user_id", "created_at"],
    )

    op.create_table(
        "resource_view_history",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("resource_id", sa.Integer(), nullable=False),
        sa.Column(
            "viewed_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["resource_id"], ["resources.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_resource_view_history_resource_id",
        "resource_view_history",
        ["resource_id"],
    )
    op.create_index(
        "ix_resource_view_history_user_id",
        "resource_view_history",
        ["user_id"],
    )
    op.create_index(
        "ix_resource_view_history_user_viewed",
        "resource_view_history",
        ["user_id", "viewed_at"],
    )
    op.create_index(
        "ix_resource_view_history_user_resource_viewed",
        "resource_view_history",
        ["user_id", "resource_id", "viewed_at"],
    )
    op.create_index(
        "ix_resource_view_history_resource_viewed",
        "resource_view_history",
        ["resource_id", "viewed_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_resource_view_history_resource_viewed",
        table_name="resource_view_history",
    )
    op.drop_index(
        "ix_resource_view_history_user_resource_viewed",
        table_name="resource_view_history",
    )
    op.drop_index(
        "ix_resource_view_history_user_viewed",
        table_name="resource_view_history",
    )
    op.drop_index(
        "ix_resource_view_history_user_id",
        table_name="resource_view_history",
    )
    op.drop_index(
        "ix_resource_view_history_resource_id",
        table_name="resource_view_history",
    )
    op.drop_table("resource_view_history")

    op.drop_index("ix_saved_resources_user_created", table_name="saved_resources")
    op.drop_index("ix_saved_resources_user_id", table_name="saved_resources")
    op.drop_index("ix_saved_resources_resource_id", table_name="saved_resources")
    op.drop_table("saved_resources")
