"""Contas de "Meus itens": quanto a pessoa pagou, quanto vale e quanto sobra depois da taxa.

Tudo em USD e em Decimal. O que depende do preço de hoje só existe quando o item vendeu nos últimos
SEM_VENDA_DIAS; sem venda, o "preço atual" é a última venda repetida e não entra em conta nenhuma.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import ROUND_CEILING, Decimal

from app.consultas.itens import SEM_VENDA_DIAS
from app.schemas.meus_itens import SituacaoPreco, TotaisPosicoes
from app.servicos.decisao import VOLUME_MINIMO
from app.servicos.taxa_steam import valor_liquido

_CENTAVO = Decimal("0.01")


@dataclass(frozen=True)
class Contas:
    situacao: SituacaoPreco
    preco_equilibrio: Decimal
    pago: Decimal
    valor_agora: Decimal | None = None
    liquido: Decimal | None = None
    resultado: Decimal | None = None
    vende_pouco: bool = False


def em_dolar(valor: Decimal, cotacao: Decimal | None) -> Decimal:
    return valor if cotacao is None else valor / cotacao


def preco_de_equilibrio(pago_unidade: Decimal) -> Decimal:
    """O menor preço de venda que, depois das taxas, devolve o que foi pago na unidade."""
    # A venda só rende centavos inteiros.
    recebe = pago_unidade.quantize(_CENTAVO, rounding=ROUND_CEILING)
    if recebe <= 0:
        return Decimal(0)
    # As taxas arredondam para baixo: a resposta fica no máximo 2 centavos abaixo de recebe x 1,15.
    preco = max((recebe * Decimal("1.15")).quantize(_CENTAVO) - 3 * _CENTAVO, recebe)
    while valor_liquido(preco) < recebe:
        preco += _CENTAVO
    return preco


def situacao_do_preco(
    preco: Decimal | None, data_ultima_venda: date | None, hoje: date
) -> SituacaoPreco:
    if preco is None:
        return "sem_preco"
    # Conta a partir de hoje, não do último preço: item que saiu da coleta também fica sem preço.
    if data_ultima_venda is None or data_ultima_venda < hoje - timedelta(days=SEM_VENDA_DIAS):
        return "sem_venda"
    return "ok"


def calcular(
    quantidade: int,
    pago_unidade: Decimal,
    preco: Decimal | None,
    *,
    data_ultima_venda: date | None,
    volume_7d: int | None,
    hoje: date,
) -> Contas:
    situacao = situacao_do_preco(preco, data_ultima_venda, hoje)
    pago = pago_unidade * quantidade
    equilibrio = preco_de_equilibrio(pago_unidade)
    if situacao != "ok":
        return Contas(situacao, equilibrio, pago)
    valor = preco * quantidade
    # Cada unidade é uma venda, com o seu arredondamento e o seu mínimo de taxa.
    liquido = valor_liquido(preco) * quantidade
    return Contas(
        situacao,
        equilibrio,
        pago,
        valor_agora=valor,
        liquido=liquido,
        resultado=liquido - pago,
        vende_pouco=(volume_7d or 0) < VOLUME_MINIMO,
    )


def somar(contas: Sequence[Contas]) -> TotaisPosicoes:
    dentro = [c for c in contas if c.situacao == "ok"]
    return TotaisPosicoes(
        compras=len(contas),
        contadas=len(dentro),
        sem_venda=sum(c.situacao == "sem_venda" for c in contas),
        sem_preco=sum(c.situacao == "sem_preco" for c in contas),
        pago_fora=float(sum(c.pago for c in contas if c.situacao != "ok")),
        vende_pouco=sum(c.vende_pouco for c in dentro),
        pago=float(sum(c.pago for c in dentro)),
        valor_agora=float(sum(c.valor_agora for c in dentro)),
        liquido=float(sum(c.liquido for c in dentro)),
        resultado=float(sum(c.resultado for c in dentro)),
    )
