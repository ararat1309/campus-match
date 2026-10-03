"""Identity and universities. No destructive downgrade in shared environments."""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "universities",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("slug", sa.String(100), nullable=False, unique=True),
        sa.Column("name", sa.String(250), nullable=False),
    )
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("telegram_id", sa.BigInteger(), nullable=False, unique=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_table(
        "university_memberships",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("university_id", sa.Uuid(), sa.ForeignKey("universities.id"), nullable=False),
        sa.Column("verified_at", sa.DateTime(timezone=True)),
        sa.UniqueConstraint("user_id", "university_id"),
    )
    op.create_index("ix_university_memberships_user_id", "university_memberships", ["user_id"])
    op.create_index(
        "ix_university_memberships_university_id", "university_memberships", ["university_id"]
    )


def downgrade():
    raise RuntimeError("Destructive downgrade disabled. Restore a backup into a NEW database.")
