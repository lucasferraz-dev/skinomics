"""índice parcial para achar a última venda real de cada item

Revision ID: 9d2e4b7a1c60
Revises: 3f7a9c2e1b55
Create Date: 2026-12-28 12:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "9d2e4b7a1c60"
down_revision: str | Sequence[str] | None = "3f7a9c2e1b55"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Itens parados há anos têm milhares de dias preenchidos seguidos; sem este índice a busca
    # pela última venda real desceria a série inteira de cada um.
    op.create_index(
        "ix_preco_diario_ultima_venda",
        "preco_diario",
        ["item_id", "data"],
        postgresql_where=sa.text("NOT preenchido"),
    )


def downgrade() -> None:
    op.drop_index("ix_preco_diario_ultima_venda", table_name="preco_diario")
