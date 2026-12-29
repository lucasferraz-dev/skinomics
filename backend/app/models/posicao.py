from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Numeric, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.tipos import enum_texto


class Moeda(StrEnum):
    USD = "USD"
    BRL = "BRL"


class Posicao(Base):
    """Uma compra do usuário: quantas unidades de um item e quanto pagou em cada uma.

    O mesmo item pode ter várias compras, cada uma com o seu preço. Guarda o valor como a pessoa
    digitou e o equivalente em dólar, que é o usado nas contas porque a série de preços é em USD.
    """

    __tablename__ = "posicao"
    __table_args__ = (
        CheckConstraint("quantidade BETWEEN 1 AND 10000", name="quantidade_valida"),
        CheckConstraint("valor_pago >= 0 AND valor_pago_usd >= 0", name="valor_nao_negativo"),
        # Sem a cotação não daria para saber de onde saiu o valor em dólar.
        CheckConstraint("(moeda = 'USD') = (cotacao IS NULL)", name="cotacao_so_fora_do_dolar"),
        CheckConstraint("cotacao IS NULL OR cotacao > 0", name="cotacao_positiva"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(
        ForeignKey("usuario.id", ondelete="CASCADE"), index=True
    )
    item_id: Mapped[int] = mapped_column(ForeignKey("item.id"))
    quantidade: Mapped[int]
    # Por unidade, na moeda digitada. Zero vale: item que caiu no jogo ou foi presente.
    valor_pago: Mapped[Decimal] = mapped_column(Numeric(14, 4))
    moeda: Mapped[Moeda] = mapped_column(enum_texto(Moeda, "moeda_posicao"))
    # Quantos reais valia um dólar na conversão; nula quando a compra foi em dólar.
    cotacao: Mapped[Decimal | None] = mapped_column(Numeric(12, 6))
    # Seis casas: um item de centavos de real vira fração de centavo de dólar.
    valor_pago_usd: Mapped[Decimal] = mapped_column(Numeric(16, 6))
    data_compra: Mapped[date | None]
    criado_em: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
