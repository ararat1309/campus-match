"""Add study levels and private student verification requests."""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("profiles", sa.Column("study_level", sa.String(20), nullable=True))
    op.create_table(
        "verification_requests",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("display_name", sa.String(60), nullable=False),
        sa.Column("university_name", sa.String(150), nullable=False),
        sa.Column("kind", sa.String(30), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("document_key", sa.String(40), nullable=True),
        sa.Column("reason", sa.String(250), nullable=False, server_default=""),
        sa.Column("reviewer", sa.String(100), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_verification_requests_user_id", "verification_requests", ["user_id"])


def downgrade():
    raise RuntimeError("Destructive downgrade disabled; restore into a NEW database.")
