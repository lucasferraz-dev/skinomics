from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Numeric, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

# Mercados de fora da Steam, com o nome do arquivo no CSGO Trader (app/coleta/precos_externos.py).
MERCADOS_EXTERNOS = ("buff163", "csfloat", "skinport")


class PrecoExterno(Base):
    """Foto diária do preço de um item do CS2 em um mercado de fora da Steam, em USD.

    Serve de feature para o modelo: o preço da Steam costuma seguir esses mercados com atraso.
    Só há do dia da coleta em diante (a fonte não tem histórico): a série cresce um dia por vez.
    """

    __tablename__ = "preco_externo"
    __table_args__ = (
        CheckConstraint("mercado in ('buff163', 'csfloat', 'skinport')", name="mercado_conhecido"),
        CheckConstraint("menor_preco is null or menor_preco > 0", name="menor_preco_positivo"),
        CheckConstraint("maior_oferta is null or maior_oferta > 0", name="maior_oferta_positiva"),
    )

    item_id: Mapped[int] = mapped_column(ForeignKey("item.id"), primary_key=True)
    mercado: Mapped[str] = mapped_column(String(20), primary_key=True)
    data: Mapped[date] = mapped_column(primary_key=True, index=True)
    # Menor anúncio de venda e maior ordem de compra; a Skinport não tem ordens de compra.
    menor_preco: Mapped[Decimal | None] = mapped_column(Numeric(12, 4))
    maior_oferta: Mapped[Decimal | None] = mapped_column(Numeric(12, 4))
    coletado_em: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
