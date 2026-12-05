"""cria preco_externo

Revision ID: 3f7a9c2e1b55
Revises: 8c41d2e6f0a3
Create Date: 2026-12-04 19:30:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "3f7a9c2e1b55"
down_revision: str | Sequence[str] | None = "8c41d2e6f0a3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "preco_externo",
        sa.Column("item_id", sa.Integer(), nullable=False),
        sa.Column("mercado", sa.String(length=20), nullable=False),
        sa.Column("data", sa.Date(), nullable=False),
        sa.Column("menor_preco", sa.Numeric(precision=12, scale=4), nullable=True),
        sa.Column("maior_oferta", sa.Numeric(precision=12, scale=4), nullable=True),
        sa.Column(
            "coletado_em",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "mercado in ('buff163', 'csfloat', 'skinport')",
            name=op.f("ck_preco_externo_mercado_conhecido"),
        ),
        sa.CheckConstraint(
            "menor_preco is null or menor_preco > 0",
            name=op.f("ck_preco_externo_menor_preco_positivo"),
        ),
        sa.CheckConstraint(
            "maior_oferta is null or maior_oferta > 0",
            name=op.f("ck_preco_externo_maior_oferta_positiva"),
        ),
        sa.ForeignKeyConstraint(
            ["item_id"], ["item.id"], name=op.f("fk_preco_externo_item_id_item")
        ),
        sa.PrimaryKeyConstraint("item_id", "mercado", "data", name=op.f("pk_preco_externo")),
    )
    op.create_index(op.f("ix_preco_externo_data"), "preco_externo", ["data"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_preco_externo_data"), table_name="preco_externo")
    op.drop_table("preco_externo")
