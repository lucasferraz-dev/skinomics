from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.previsao import HorizontePrevisao
from app.servicos.risco_oportunidade import NivelRisco


class Oportunidade(BaseModel):
    posicao: int
    item_id: int
    appid: int = Field(description="Jogo do item na Steam (440 = TF2, 730 = CS2).")
    nome: str
    tipo: str | None
    icon_url: str | None
    raridade: str | None = Field(None, description="Cor da raridade em hex (só CS2)")
    preco_atual: float = Field(description="Preço disponível na data-base, que pode ser histórica.")
    preco_previsto: float
    margem_estimada: float = Field(description="Margem bruta como fração: 0.10 = 10%; sem taxas.")
    margem_apos_taxa: float = Field(
        description="Margem de quem revende na Steam pelo preço previsto, já sem as duas taxas."
    )
    cobre_taxa: bool = Field(description="O valor recebido na revenda paga o preço de hoje.")
    diferenca_estimada: float = Field(description="Preço previsto menos preço-base, em USD.")
    risco: NivelRisco
    motivos_risco: list[str]
    volume_medio_7d: float | None
    volatilidade_30d: float | None = Field(
        description="Desvio dos log-retornos diários, sem anualizar."
    )
    data_base: date
    desatualizada: bool = Field(description="Data-base com mais de 7 dias (UTC).")
    data_alvo: date
    janela_inicio: date
    janela_fim: date
    gerada_em: datetime


class RankingOportunidades(BaseModel):
    itens: list[Oportunidade]
    appid: int
    horizonte: HorizontePrevisao
    moeda: Literal["USD"] = "USD"
    total: int = 0
    total_cobre_taxa: int = Field(
        0, description="Quantos do total têm alta prevista que paga a taxa da Steam."
    )
    pagina: int
    por_pagina: int
    modelo_versao: str | None = None
    data_base: date | None = None
    itens_sem_previsao_compativel: int = 0
    itens_pouco_confiaveis: int = Field(
        0,
        description="Altas previstas fora do ranking: item no menor preço da Steam, com menos de "
        "70 vendas na semana ou com faixa de previsão mais larga que metade do preço previsto.",
    )
    itens_desatualizados: int = 0
    motivo: Literal["sem_modelo_ativo", "aguardando_previsoes", "sem_margem_positiva"] | None = None
