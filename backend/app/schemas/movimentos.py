from datetime import date
from typing import Literal

from pydantic import BaseModel, Field

TipoMovimento = Literal["preco", "vendas"]


class MovimentoItem(BaseModel):
    item_id: int
    appid: int
    nome: str
    icon_url: str | None
    raridade: str | None = None
    tipo: TipoMovimento
    data: date = Field(description="Dia do movimento: o último dia completo deste item.")
    dias: int = Field(description="Em quantos dias mudou (1 ou 3); em vendas é sempre 1.")
    antes: float = Field(
        description="Preço no começo da janela, ou as vendas de um dia típico do último mês."
    )
    depois: float = Field(description="Preço ou vendas no dia do movimento.")
    variacao: float = Field(description="Fração: 0.38 = subiu 38%.")
    normal_ate: float = Field(
        description="Até quanto o item foi em 95% dos 90 dias anteriores: variação sem sinal "
        "(fração) em preço, vendas por dia em vendas."
    )
    escore: float = Field(description="Quantas vezes a dispersão normal do próprio item.")
    dias_comparados: int
    serie: list[float] = Field(description="Preço ou vendas dos últimos 30 dias, um por dia.")
    em_massa: bool = Field(
        False, description="Muitos itens do jogo saíram do normal junto com este (ver em_massa)."
    )


class MovimentoEmMassa(BaseModel):
    """Muitos itens do jogo saíram do normal de uma vez; a tela diz quantos e lista os maiores."""

    appid: int
    tipo: TipoMovimento
    data: date
    itens: int
    avaliados: int


class JogoComparado(BaseModel):
    appid: int
    data: date = Field(description="Último dia que a maior parte dos itens do jogo já tem.")
    desatualizado: bool = Field(description="A data tem mais de 2 dias.")
    avaliados: int = Field(description="Itens com vendas suficientes para comparar.")


class Movimentos(BaseModel):
    jogos: list[JogoComparado] = Field(description="Vazia enquanto não há preço coletado.")
    itens: list[MovimentoItem] = Field(description="Do mais fora do comum para o menos.")
    em_massa: list[MovimentoEmMassa]
