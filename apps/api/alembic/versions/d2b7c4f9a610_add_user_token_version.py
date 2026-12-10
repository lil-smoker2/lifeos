"""Persist token version for JWT revocation."""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "d2b7c4f9a610"
down_revision: Union[str, Sequence[str], None] = "00b73dace3e5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("token_version", sa.Integer(), nullable=False, server_default="0"))


def downgrade() -> None:
    op.drop_column("users", "token_version")
