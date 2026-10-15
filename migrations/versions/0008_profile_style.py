"""Add profile backgrounds and allow styling without a reserved plate."""

import sqlalchemy as sa
from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "club_styles", sa.Column("pattern", sa.String(20), nullable=False, server_default="solid")
    )
    op.add_column("club_styles", sa.Column("emoji", sa.String(64), nullable=True))
    op.alter_column("club_styles", "plate", existing_type=sa.String(12), nullable=True)


def downgrade():
    raise RuntimeError("Use a forward migration; preserve saved profile styles.")
