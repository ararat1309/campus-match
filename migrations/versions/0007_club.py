"""Add payment grants and unique club identities without changing existing data."""

import sqlalchemy as sa
from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "club_grants",
        sa.Column("charge_id", sa.String(200), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("product", sa.String(20), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True)),
        sa.Column("superlike", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("rewind", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("instant", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("revoked", sa.Boolean(), nullable=False, server_default="false"),
    )
    op.create_index("ix_club_grants_user_id", "club_grants", ["user_id"])
    op.create_table(
        "club_styles",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), primary_key=True),
        sa.Column("plate", sa.String(12), nullable=False, unique=True),
        sa.Column("palette", sa.String(20), nullable=False, server_default="champagne"),
    )
    op.create_table(
        "club_orders",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("product", sa.String(20), nullable=False),
        sa.Column("stars", sa.Integer(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_index("ix_club_orders_user_id", "club_orders", ["user_id"])
    op.create_table(
        "club_uses",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), primary_key=True),
        sa.Column("request_id", sa.Uuid(), primary_key=True),
        sa.Column("target_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
    )


def downgrade():
    raise RuntimeError("Destructive downgrade disabled; restore into a NEW database.")
