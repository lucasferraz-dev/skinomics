"""Movimentos fora do comum: o último dia de um item comparado com o passado do próprio item.

É um fato sobre dados que já aconteceram; não prevê nada nem diz a causa. A dispersão "normal" é
robusta (MAD e percentil 95 dos últimos 90 dias), para um pico antigo não esconder um novo.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from math import exp, log
from statistics import median
from typing import Literal

TipoMovimento = Literal["preco", "vendas"]

JANELA_DIAS = 90
# Dias com venda de verdade exigidos no passado; com menos, não dá para dizer o que é normal.
MINIMO_DE_DIAS = 30
JANELAS_DE_PRECO = (1, 3)
JANELA_NIVEL_DIAS = 7

# Itens no piso da Steam (US$ 0,03) não têm para onde cair, e 1 centavo já seria +33%.
PRECO_PISO = 0.035
# Preço médio de um dia com 2 ou 3 vendas é sorte de quem anunciou, não movimento do item.
VENDAS_MINIMAS_POR_DIA = 5

# Calibrado em dez/2026 com 40 itens e 300 dias: daria uns 2 a 3 itens por dia nos 650 do site.
ESCORE_MINIMO = 4.0
VARIACAO_MINIMA_PRECO = 0.10
DIFERENCA_MINIMA_PRECO = 0.03
# Vendas oscilam muito mais que preço: só conta a partir do triplo do dia típico.
RAZAO_MINIMA_VENDAS = 3.0
DIFERENCA_MINIMA_VENDAS = 50
# Pisos da dispersão: uma série parada (MAD zero) não pode dar escore infinito.
DISPERSAO_MINIMA_PRECO = 0.01
DISPERSAO_MINIMA_VENDAS = 0.10

# Iguala o MAD e o percentil 95 ao desvio padrão numa distribuição normal.
_MAD_PARA_DESVIO = 1.4826
_P95_PARA_DESVIO = 1.96


@dataclass(frozen=True)
class PontoDia:
    data: date
    preco: float
    volume: int
    preenchido: bool = False


@dataclass(frozen=True)
class Movimento:
    tipo: TipoMovimento
    data: date
    # Em quantos dias o preço mudou; em vendas é sempre 1.
    dias: int
    # Preço: valor no começo da janela e no último dia. Vendas: dia típico e último dia.
    antes: float
    depois: float
    variacao: float
    # Preço: maior variação (fração, sem sinal) em 95% das janelas do passado.
    # Vendas: vendas por dia que 95% dos dias do passado não passaram.
    normal_ate: float
    escore: float
    dias_comparados: int


def detectar_movimentos(pontos: Sequence[PontoDia]) -> list[Movimento]:
    """Os movimentos do último dia da série: no máximo um de preço e um de vendas."""
    if not pontos:
        return []
    ultimo = max(p.data for p in pontos)
    # Dia preenchido repete o preço anterior com volume 0: não é negociação.
    reais = {p.data: p for p in pontos if not p.preenchido and p.volume > 0 and p.data <= ultimo}
    if ultimo not in reais:
        return []
    achados: list[Movimento] = []
    for dias in JANELAS_DE_PRECO:
        preco = _movimento_de_preco(reais, ultimo, dias)
        # "Em 1 dia" explica melhor; a janela maior só vale quando conta bem mais da história.
        if preco and (not achados or abs(preco.variacao) > 1.5 * abs(achados[0].variacao)):
            achados = [preco]
    if (vendas := _movimento_de_vendas(reais, ultimo)) is not None:
        achados.append(vendas)
    return achados


def _movimento_de_preco(reais: dict[date, PontoDia], hoje: date, dias: int) -> Movimento | None:
    passo = timedelta(days=dias)
    atual, antes = reais[hoje], reais.get(hoje - passo)
    if antes is None or min(atual.preco, antes.preco) <= PRECO_PISO:
        return None
    retorno = log(atual.preco / antes.preco)
    variacao = exp(retorno) - 1
    # Os cortes baratos vêm antes da estatística: quase todo item para aqui.
    if (
        abs(variacao) < VARIACAO_MINIMA_PRECO
        or abs(atual.preco - antes.preco) < DIFERENCA_MINIMA_PRECO
        or not _vendas_suficientes(reais, hoje, dias)
        or not _saiu_do_nivel(reais, atual, antes.data, retorno)
    ):
        return None
    # Janelas que terminam antes de a atual começar: o próprio salto não entra no "normal".
    passado = [
        log(p.preco / reais[p.data - passo].preco)
        for p in reais.values()
        if hoje - timedelta(days=JANELA_DIAS) <= p.data <= antes.data and p.data - passo in reais
    ]
    if len(passado) < MINIMO_DE_DIAS:
        return None
    escore = abs(retorno - median(passado)) / _dispersao(passado, DISPERSAO_MINIMA_PRECO)
    if escore < ESCORE_MINIMO:
        return None
    return Movimento(
        tipo="preco",
        data=hoje,
        dias=dias,
        antes=antes.preco,
        depois=atual.preco,
        variacao=variacao,
        normal_ate=_percentil_95([abs(exp(r) - 1) for r in passado]),
        escore=escore,
        dias_comparados=len(passado),
    )


def _saiu_do_nivel(
    reais: dict[date, PontoDia], atual: PontoDia, inicio: date, retorno: float
) -> bool:
    """O preço ficou longe da semana anterior, no mesmo sentido do salto.

    Sem isto, a volta ao normal depois de um pico de um dia apareceria como queda fora do comum.
    """
    semana = [
        p.preco
        for p in reais.values()
        if inicio - timedelta(days=JANELA_NIVEL_DIAS) < p.data <= inicio
    ]
    desvio = log(atual.preco / median(semana))
    return desvio * retorno > 0 and abs(exp(desvio) - 1) >= VARIACAO_MINIMA_PRECO


def _vendas_suficientes(reais: dict[date, PontoDia], hoje: date, dias: int) -> bool:
    mes = [
        reais[dia].volume if (dia := hoje - timedelta(days=n)) in reais else 0
        for n in range(dias, dias + 30)
    ]
    return (
        median(mes) >= VENDAS_MINIMAS_POR_DIA
        and min(reais[hoje].volume, reais[hoje - timedelta(days=dias)].volume)
        >= VENDAS_MINIMAS_POR_DIA
    )


def _movimento_de_vendas(reais: dict[date, PontoDia], hoje: date) -> Movimento | None:
    """Só vendas acima do normal: uma queda é igual a um dia que a Steam ainda não fechou."""
    atual = reais[hoje]
    # O nível é o do último mês, para um item que vende cada vez mais não aparecer todo dia.
    mes = [p.volume for p in reais.values() if hoje - timedelta(days=30) <= p.data < hoje]
    if atual.preco <= PRECO_PISO or not mes:
        return None
    tipico = median(mes)
    if (
        tipico < VENDAS_MINIMAS_POR_DIA
        or atual.volume < tipico * RAZAO_MINIMA_VENDAS
        or atual.volume - tipico < DIFERENCA_MINIMA_VENDAS
    ):
        return None
    passado = [
        p.volume for p in reais.values() if hoje - timedelta(days=JANELA_DIAS) <= p.data < hoje
    ]
    if len(passado) < MINIMO_DE_DIAS:
        return None
    normal_ate = _percentil_95(passado)
    dispersao = _dispersao([log(v) for v in passado], DISPERSAO_MINIMA_VENDAS)
    escore = log(atual.volume / tipico) / dispersao
    if escore < ESCORE_MINIMO or atual.volume <= normal_ate:
        return None
    return Movimento(
        tipo="vendas",
        data=hoje,
        dias=1,
        antes=tipico,
        depois=atual.volume,
        variacao=atual.volume / tipico - 1,
        normal_ate=normal_ate,
        escore=escore,
        dias_comparados=len(passado),
    )


def _dispersao(passado: Sequence[float], piso: float) -> float:
    """Desvio típico robusto: o maior entre MAD, percentil 95 e o piso.

    O percentil 95 cobre o item quieto na maioria dos dias que salta de vez em quando: o MAD dele
    é quase zero e qualquer salto comum pareceria raro.
    """
    meio = median(passado)
    desvios = [abs(v - meio) for v in passado]
    return max(median(desvios) * _MAD_PARA_DESVIO, _percentil_95(desvios) / _P95_PARA_DESVIO, piso)


def _percentil_95(valores: Sequence[float]) -> float:
    ordenados = sorted(valores)
    posicao = 0.95 * (len(ordenados) - 1)
    baixo = int(posicao)
    alto = min(baixo + 1, len(ordenados) - 1)
    return ordenados[baixo] + (ordenados[alto] - ordenados[baixo]) * (posicao - baixo)
