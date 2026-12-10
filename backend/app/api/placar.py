from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.consultas.placar import montar_placar
from app.db.session import obter_sessao
from app.schemas.placar import Placar
from app.schemas.previsao import HorizontePrevisao

router = APIRouter(prefix="/placar", tags=["placar"])


@router.get("")
def placar(
    sessao: Annotated[Session, Depends(obter_sessao)],
    horizonte: HorizontePrevisao = HorizontePrevisao.SEMANA,
    appid: Annotated[int | None, Query(description="440 = TF2, 730 = CS2; vazio = os dois")] = None,
    quantas: Annotated[int, Query(ge=0, le=200)] = 60,
) -> Placar:
    """Previsões já vencidas, comparadas com o preço real: acertos de direção e da faixa de 80%."""
    return montar_placar(sessao, horizonte, appid, quantas)
