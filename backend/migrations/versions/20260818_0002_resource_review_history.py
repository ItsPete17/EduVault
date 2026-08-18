"""Add immutable resource review history.

Revision ID: 20260818_0002
Revises: 20260818_0001
Create Date: 2026-08-18
"""
from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = "20260818_0002"
down_revision: str | None = "20260818_0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


review_decision = postgresql.ENUM(
    "approved", "rejected", name="review_decision", create_type=False
)


def upgrade() -> None:
    bind = op.get_bind()
    review_decision.create(bind, checkfirst=True)
    op.create_table(
        "resource_reviews",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("resource_id", sa.Integer(), nullable=False),
        sa.Column("reviewer_id", sa.Integer(), nullable=False),
        sa.Column("decision", review_decision, nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["resource_id"],
            ["resources.id"],
            ondelete="CASCADE",
            name="fk_resource_reviews_resource_id_resources",
        ),
        sa.ForeignKeyConstraint(
            ["reviewer_id"],
            ["users.id"],
            ondelete="RESTRICT",
            name="fk_resource_reviews_reviewer_id_users",
        ),
    )
    op.create_index(
        "ix_resource_reviews_resource_id", "resource_reviews", ["resource_id"]
    )
    op.create_index(
        "ix_resource_reviews_reviewer_id", "resource_reviews", ["reviewer_id"]
    )
    op.create_index(
        "ix_resource_reviews_created_at", "resource_reviews", ["created_at"]
    )
    op.create_index(
        "ix_resource_reviews_resource_created_at",
        "resource_reviews",
        ["resource_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_table("resource_reviews")
    bind = op.get_bind()
    review_decision.drop(bind, checkfirst=True)
