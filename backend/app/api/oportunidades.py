from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.coleta.steam import TF2
from app.consultas.oportunidades import listar_oportunidades
from app.db.session import obter_sessao
from app.schemas.oportunidade import RankingOportunidades
from app.schemas.previsao import HorizontePrevisao

router = APIRouter(prefix="/oportunidades", tags=["oportunidades"])


@router.get("")
def ranking(
    sessao: Annotated[Session, Depends(obter_sessao)],
    horizonte: HorizontePrevisao = HorizontePrevisao.SEMANA,
    # Sem o jogo vale o TF2, o único que o ranking tinha: quem já chama a rota não muda de resposta.
    appid: Annotated[int, Query(description="440 = TF2, 730 = CS2")] = TF2,
    pagina: Annotated[int, Query(ge=1)] = 1,
    por_pagina: Annotated[int, Query(ge=1, le=50)] = 20,
) -> RankingOportunidades:
    """Altas previstas de um jogo, em ordem de margem após a taxa da Steam, com o risco."""
    return listar_oportunidades(sessao, horizonte, pagina, por_pagina, appid=appid)
