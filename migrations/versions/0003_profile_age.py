"""Accept self-reported age without inventing a birth date."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("profiles", sa.Column("age", sa.Integer(), nullable=True))
    op.alter_column("profiles", "birth_date", nullable=True)


def downgrade():
    raise RuntimeError("Destructive downgrade disabled; restore into a NEW database.")
