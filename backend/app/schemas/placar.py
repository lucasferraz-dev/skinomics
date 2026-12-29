from datetime import date

from pydantic import BaseModel, Field

from app.schemas.previsao import HorizontePrevisao


class PrevisaoConferida(BaseModel):
    item_id: int
    appid: int
    nome: str
    icon_url: str | None
    raridade: str | None = None
    data_base: date
    data_alvo: date
    preco_base: float
    preco_previsto: float
    preco_real: float = Field(
        description="Média do preço na janela da previsão (janela_inicio a janela_fim)."
    )
    janela_inicio: date
    janela_fim: date
    intervalo_inferior: float | None
    intervalo_superior: float | None
    direcao_prevista: int = Field(description="1 sobe, -1 cai, 0 fica (variação dentro de 1%).")
    direcao_real: int
    acertou_direcao: bool
    dentro_da_faixa: bool | None = Field(description="Nulo quando a previsão não tinha faixa.")


class RodadaPlacar(BaseModel):
    """Todas as previsões feitas num mesmo dia, conferidas juntas."""

    data_base: date
    total: int
    acertos: int
    com_faixa: int = 0
    dentro_da_faixa: int = 0


class Placar(BaseModel):
    horizonte: HorizontePrevisao
    appid: int | None
    total: int = Field(description="Previsões cuja data-alvo já tem preço real.")
    acertos_direcao: int
    com_faixa: int
    dentro_da_faixa: int
    com_movimento: int = Field(
        0, description="Previsões em que o previsto e o real saíram do preço-base (régua do teste)."
    )
    acertos_movimento: int = Field(
        0, description="Dessas, quantas acertaram se subia ou caía, como no teste do treino."
    )
    descartadas_base_corrigida: int = Field(
        0, description="Feitas sobre um preço-base que a coleta corrigiu depois; ficam de fora."
    )
    rodadas: list[RodadaPlacar] = Field(description="Da mais antiga para a mais recente.")
    conferidas: list[PrevisaoConferida] = Field(
        description="As mais recentes primeiro, acertos e erros misturados."
    )
