"""items catalogue and KES default

Revision ID: e7c2b4a9f1d3
Revises: c3f1a9d2b7e4
Create Date: 2026-12-06 14:20:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'e7c2b4a9f1d3'
down_revision: Union[str, Sequence[str], None] = 'c3f1a9d2b7e4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Food prices become a general item catalogue: food, clothes, or anything else.
    op.rename_table('food_items', 'saved_items')
    op.drop_index('ix_food_items_user_id', table_name='saved_items')
    op.create_index('ix_saved_items_user_id', 'saved_items', ['user_id'], unique=False)
    op.add_column(
        'saved_items',
        sa.Column('kind', sa.String(16), nullable=False, server_default='food'),
    )

    # Kenyan shillings are the default workspace currency. Existing amounts are
    # relabelled, not converted, which matches how the currency switch behaves.
    op.execute("UPDATE budgets SET currency = 'KES'")
    op.execute("UPDATE transactions SET currency = 'KES'")

    # The old week was generated as flat-priced placeholders. Clear it so the
    # next read rebuilds the menu from the saved food items and their prices.
    op.execute("DELETE FROM food_timetable")


def downgrade() -> None:
    op.execute("UPDATE transactions SET currency = 'USD'")
    op.execute("UPDATE budgets SET currency = 'USD'")
    op.drop_column('saved_items', 'kind')
    op.drop_index('ix_saved_items_user_id', table_name='saved_items')
    op.create_index('ix_food_items_user_id', 'saved_items', ['user_id'], unique=False)
    op.rename_table('saved_items', 'food_items')
