"""Add swipes, unique paired conversations and idempotent messages."""

import sqlalchemy as sa
from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "swipes",
        sa.Column("actor_id", sa.Uuid(), sa.ForeignKey("users.id"), primary_key=True),
        sa.Column("target_id", sa.Uuid(), sa.ForeignKey("users.id"), primary_key=True),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
    )
    op.create_index("ix_swipes_target_kind", "swipes", ["target_id", "kind"])
    op.create_index("ix_swipes_actor_created", "swipes", ["actor_id", "created_at"])
    op.create_table(
        "conversations",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("low_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("high_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("requester_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("accepted", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("low_id", "high_id"),
    )
    op.create_index("ix_conversations_low_id", "conversations", ["low_id"])
    op.create_index("ix_conversations_high_id", "conversations", ["high_id"])
    op.create_table(
        "chat_messages",
        sa.Column("id", sa.BigInteger(), sa.Identity(), primary_key=True),
        sa.Column("conversation_id", sa.Uuid(), sa.ForeignKey("conversations.id"), nullable=False),
        sa.Column("sender_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("client_id", sa.Uuid(), nullable=False),
        sa.Column("text", sa.String(2000), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.UniqueConstraint("conversation_id", "sender_id", "client_id"),
    )
    op.create_index("ix_chat_messages_conversation_id", "chat_messages", ["conversation_id"])
    op.create_table(
        "user_blocks",
        sa.Column("actor_id", sa.Uuid(), sa.ForeignKey("users.id"), primary_key=True),
        sa.Column("target_id", sa.Uuid(), sa.ForeignKey("users.id"), primary_key=True),
    )


def downgrade():
    raise RuntimeError("Destructive downgrade disabled; restore into a NEW database.")
