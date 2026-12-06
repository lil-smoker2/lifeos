"""transaction_categories_and_envelopes

Revision ID: c3f1a9d2b7e4
Revises: 8b2c3d4e5f6a
Create Date: 2026-12-06 13:55:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c3f1a9d2b7e4'
down_revision: Union[str, Sequence[str], None] = '8b2c3d4e5f6a'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('transactions', sa.Column('category', sa.String(32), nullable=False, server_default=''))
    op.add_column('budgets', sa.Column('transport_pct', sa.Integer(), nullable=False, server_default='5'))
    op.add_column('budgets', sa.Column('bills_pct', sa.Integer(), nullable=False, server_default='5'))
    op.add_column('budgets', sa.Column('other_pct', sa.Integer(), nullable=False, server_default='5'))

    # Keep every existing allocation at 100% after adding three new envelopes:
    # whatever is left goes to the savings reserve.
    op.execute(
        "UPDATE budgets SET savings_pct = CASE "
        "WHEN 100 - food_pct - rent_pct - 15 > 0 THEN 100 - food_pct - rent_pct - 15 "
        "ELSE 0 END"
    )

    # Backfill envelope categories for transactions recorded before categories existed.
    op.execute("UPDATE transactions SET category = 'rent' WHERE type = 'expense' AND category = '' AND lower(label) LIKE '%rent%'")
    op.execute("UPDATE transactions SET category = 'food' WHERE type = 'expense' AND category = '' AND (lower(label) LIKE '%grocer%' OR lower(label) LIKE '%dinner%' OR lower(label) LIKE '%food%')")
    op.execute("UPDATE transactions SET category = 'bills' WHERE type = 'expense' AND category = '' AND (lower(label) LIKE '%bill%' OR lower(label) LIKE '%internet%' OR lower(label) LIKE '%electric%' OR lower(label) LIKE '%water%')")
    op.execute("UPDATE transactions SET category = 'transport' WHERE type = 'expense' AND category = '' AND (lower(label) LIKE '%matatu%' OR lower(label) LIKE '%fuel%' OR lower(label) LIKE '%transport%' OR lower(label) LIKE '%bus%')")
    op.execute("UPDATE transactions SET category = 'other' WHERE type = 'expense' AND category = '' AND (lower(label) LIKE '%study%' OR lower(label) LIKE '%material%' OR lower(label) LIKE '%book%')")


def downgrade() -> None:
    op.drop_column('budgets', 'other_pct')
    op.drop_column('budgets', 'bills_pct')
    op.drop_column('budgets', 'transport_pct')
    op.drop_column('transactions', 'category')
