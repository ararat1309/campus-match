"""Add private photos, profile details and explicit registration completion."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "profiles",
        sa.Column("details", JSONB(), nullable=False, server_default=sa.text("'{}'::jsonb")),
    )
    op.add_column("profiles", sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True))
    op.create_table(
        "profile_photos",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
    )
    op.create_index("ix_profile_photos_user_id", "profile_photos", ["user_id"])


def downgrade():
    raise RuntimeError("Destructive downgrade disabled; restore into a NEW database.")
