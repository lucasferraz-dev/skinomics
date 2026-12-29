"""cria posicao (Meus itens)

Revision ID: c4b8f1e63d27
Revises: 9d2e4b7a1c60
Create Date: 2026-12-28 21:00:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "c4b8f1e63d27"
down_revision: str | Sequence[str] | None = "9d2e4b7a1c60"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "posicao",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("usuario_id", sa.Integer(), nullable=False),
        sa.Column("item_id", sa.Integer(), nullable=False),
        sa.Column("quantidade", sa.Integer(), nullable=False),
        sa.Column("valor_pago", sa.Numeric(precision=14, scale=4), nullable=False),
        sa.Column(
            "moeda",
            sa.Enum(
                "USD",
                "BRL",
                name="moeda_posicao",
                native_enum=False,
                create_constraint=True,
                length=20,
            ),
            nullable=False,
        ),
        sa.Column("cotacao", sa.Numeric(precision=12, scale=6), nullable=True),
        sa.Column("valor_pago_usd", sa.Numeric(precision=16, scale=6), nullable=False),
        sa.Column("data_compra", sa.Date(), nullable=True),
        sa.Column(
            "criado_em",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "quantidade BETWEEN 1 AND 10000", name=op.f("ck_posicao_quantidade_valida")
        ),
        sa.CheckConstraint(
            "valor_pago >= 0 AND valor_pago_usd >= 0", name=op.f("ck_posicao_valor_nao_negativo")
        ),
        sa.CheckConstraint(
            "(moeda = 'USD') = (cotacao IS NULL)",
            name=op.f("ck_posicao_cotacao_so_fora_do_dolar"),
        ),
        sa.CheckConstraint(
            "cotacao IS NULL OR cotacao > 0", name=op.f("ck_posicao_cotacao_positiva")
        ),
        sa.ForeignKeyConstraint(["item_id"], ["item.id"], name=op.f("fk_posicao_item_id_item")),
        sa.ForeignKeyConstraint(
            ["usuario_id"],
            ["usuario.id"],
            name=op.f("fk_posicao_usuario_id_usuario"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_posicao")),
    )
    op.create_index(op.f("ix_posicao_usuario_id"), "posicao", ["usuario_id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_posicao_usuario_id"), table_name="posicao")
    op.drop_table("posicao")
