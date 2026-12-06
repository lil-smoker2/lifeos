"""meal slots for saved items

Revision ID: f4a9c1d8e2b7
Revises: e7c2b4a9f1d3
Create Date: 2026-12-06 14:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'f4a9c1d8e2b7'
down_revision: Union[str, Sequence[str], None] = 'e7c2b4a9f1d3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        'saved_items',
        sa.Column('meal_slot', sa.String(16), nullable=False, server_default='any'),
    )

    # Give items that already exist a sensible slot so the generated menu keeps
    # chai at breakfast and ugali at supper.
    op.execute(
        "UPDATE saved_items SET meal_slot = 'breakfast' WHERE kind = 'food' AND lower(name) IN "
        "('chai', 'mandazi', 'milk', 'tea', 'maize porridge & tea', 'millet porridge & milk', 'tea & mandazi')"
    )
    op.execute(
        "UPDATE saved_items SET meal_slot = 'lunch' WHERE kind = 'food' AND lower(name) IN "
        "('rice', 'beans', 'chapati', 'potatoes', 'pasta', 'pasta & tomato sauce', 'potatoes & eggs')"
    )
    op.execute(
        "UPDATE saved_items SET meal_slot = 'supper' WHERE kind = 'food' AND lower(name) IN "
        "('sukuma wiki', 'maize flour', 'ugali', 'ugali & sukuma wiki', 'rice & beans')"
    )


def downgrade() -> None:
    op.drop_column('saved_items', 'meal_slot')
