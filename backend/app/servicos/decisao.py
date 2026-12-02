"""
"Compro agora ou espero?": a mesma conta do site (frontend/src/lib/decisao.ts e sinal.ts), para o
bot do Discord e a página do item darem sempre a mesma resposta. Mudou lá, muda aqui.

Junta o preço de hoje contra os últimos 90 dias com a previsão de 7 dias. As chances saem da faixa
da previsão, tratando o log do preço futuro como normal, com a largura corrigida pela cobertura
medida no teste (se a faixa "de 80%" acertou só 76%, ela é mais estreita do que diz).
"""

from dataclasses import dataclass
from math import log
from statistics import NormalDist, median
from typing import Literal

Veredito = Literal["comprar", "esperar", "sem_pressa", "sem_leitura"]
MotivoSemLeitura = Literal[
    "sem_previsao", "pouco_historico", "piso", "pouco_volume", "incerteza_alta"
]

# Iguais aos de frontend/src/lib/sinal.ts.
VOLUME_MINIMO = 70
LARGURA_MAXIMA = 0.5
PRECO_PISO = 0.035
TAXA_STEAM = 0.15
# Iguais aos de frontend/src/lib/decisao.ts.
MINIMO_DIAS_HISTORICO = 30
BARATO = 0.7
CARO = 0.3
CHANCE_COMPRA = 0.6

_NORMAL = NormalDist()


@dataclass(frozen=True)
class Decisao:
    veredito: Veredito
    motivo: MotivoSemLeitura | None = None
    # Fração dos dias da janela em que o preço esteve acima do de hoje (1 = o mais barato).
    mais_barato_que: float | None = None
    distancia_mediana: float | None = None
    chance_subir: float | None = None
    # Chance de o preço em 7 dias, já sem a taxa da Steam, passar o de hoje.
    chance_lucro: float | None = None


def _quantil_da_faixa(nivel: float | None, cobertura: float | None) -> float:
    real = cobertura if cobertura is not None and 0.3 < cobertura < 0.99 else (nivel or 0.8)
    return _NORMAL.inv_cdf((1 + real) / 2)


def decidir(
    preco_hoje: float | None,
    historico: list[float],
    *,
    preco_base: float | None,
    preco_previsto: float | None,
    inferior: float | None,
    superior: float | None,
    nivel_confianca: float | None = 0.8,
    cobertura_teste: float | None = None,
    volume_7d: float | None = None,
) -> Decisao:
    if preco_hoje is None or preco_hoje <= 0 or len(historico) < MINIMO_DIAS_HISTORICO:
        return Decisao("sem_leitura", "pouco_historico")
    mais_barato_que = sum(preco > preco_hoje for preco in historico) / len(historico)
    distancia = preco_hoje / median(historico) - 1
    contexto = {"mais_barato_que": mais_barato_que, "distancia_mediana": distancia}

    if (
        preco_base is None
        or preco_previsto is None
        or inferior is None
        or superior is None
        or preco_base <= 0
        or preco_previsto <= 0
        or inferior <= 0
        or superior <= inferior
    ):
        return Decisao("sem_leitura", "sem_previsao", **contexto)
    if preco_base <= PRECO_PISO:
        return Decisao("sem_leitura", "piso", **contexto)
    if (volume_7d or 0) < VOLUME_MINIMO:
        return Decisao("sem_leitura", "pouco_volume", **contexto)
    if (superior - inferior) / preco_previsto > LARGURA_MAXIMA:
        return Decisao("sem_leitura", "incerteza_alta", **contexto)

    centro = log(preco_previsto / preco_base)
    desvio = (log(superior) - log(inferior)) / (
        2 * _quantil_da_faixa(nivel_confianca, cobertura_teste)
    )
    chance_subir = _NORMAL.cdf(centro / desvio)
    # O vendedor recebe o preço de venda dividido por (1 + taxa).
    chance_lucro = _NORMAL.cdf((centro - log(1 + TAXA_STEAM)) / desvio)

    barato = mais_barato_que >= BARATO
    caro = mais_barato_que <= CARO
    if barato and chance_subir >= CHANCE_COMPRA:
        veredito: Veredito = "comprar"
    elif (caro and chance_subir < 0.6) or chance_subir < 0.35:
        veredito = "esperar"
    else:
        veredito = "sem_pressa"
    return Decisao(veredito, None, **contexto, chance_subir=chance_subir, chance_lucro=chance_lucro)
