"""add_emoji_to_events

Revision ID: cb018c69291c
Revises: d1f6a8c2e9b4
Create Date: 2026-12-06 22:52:39.278721

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'cb018c69291c'
down_revision: Union[str, Sequence[str], None] = 'd1f6a8c2e9b4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('events', sa.Column('emoji', sa.String(length=8), nullable=False, server_default=''))


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('events', 'emoji')
