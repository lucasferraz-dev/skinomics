from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.consultas.movimentos import listar_movimentos
from app.db.session import obter_sessao
from app.schemas.movimentos import Movimentos, TipoMovimento

router = APIRouter(prefix="/movimentos", tags=["movimentos"])


@router.get("")
def movimentos(
    sessao: Annotated[Session, Depends(obter_sessao)],
    appid: Annotated[int | None, Query(description="440 = TF2, 730 = CS2; vazio = os dois")] = None,
    tipo: Annotated[TipoMovimento | None, Query(description="vazio = preço e vendas")] = None,
) -> Movimentos:
    """Itens cujo preço ou vendas, no último dia completo, saíram muito do normal deles mesmos."""
    return listar_movimentos(sessao, appid, tipo)
