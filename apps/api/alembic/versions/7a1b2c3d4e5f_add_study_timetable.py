"""add_study_timetable

Revision ID: 7a1b2c3d4e5f
Revises: 64eac760ebd2
Create Date: 2026-12-06 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '7a1b2c3d4e5f'
down_revision: Union[str, Sequence[str], None] = '64eac760ebd2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'study_timetable',
        sa.Column('id', sa.String(32), primary_key=True),
        sa.Column('user_id', sa.String(32), sa.ForeignKey('users.id', ondelete='CASCADE'), index=True),
        sa.Column('day_of_week', sa.Integer(), default=0),
        sa.Column('time', sa.String(16), default='09:00'),
        sa.Column('subject', sa.String(255)),
        sa.Column('course_id', sa.String(32), nullable=True),
        sa.Column('studied', sa.Boolean(), default=False),
    )


def downgrade() -> None:
    op.drop_table('study_timetable')