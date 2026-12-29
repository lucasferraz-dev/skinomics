"""Quanto o vendedor recebe numa venda no Mercado da Steam.

São duas taxas, 5% da Steam e 10% do jogo (TF2 e CS2), calculadas sobre o que o vendedor recebe,
cada uma arredondada para baixo ao centavo e nunca menor que um centavo. Em item caro isso dá
preço / 1,15; em item de centavos o mínimo pesa muito mais (num de US$ 0,03, sobra US$ 0,01).
"""

from decimal import ROUND_HALF_UP, Decimal

_CENTAVO = Decimal("0.01")


def _preco_para_receber(recebe: int) -> int:
    """Preço na vitrine, em centavos, para o vendedor receber `recebe`."""
    return recebe + max(recebe * 5 // 100, 1) + max(recebe * 10 // 100, 1)


def valor_liquido(preco: Decimal | float) -> Decimal:
    """O maior valor que cabe em `preco` depois das duas taxas, em dólares.

    O preço é arredondado ao centavo, porque a Steam só anuncia em centavos inteiros. Alguns
    preços não existem na Steam (nenhum valor recebido soma exatamente neles): vale o de baixo.
    """
    centavos = int((Decimal(str(preco)) / _CENTAVO).quantize(Decimal(1), rounding=ROUND_HALF_UP))
    # Preço / 1,15 erra por um ou dois centavos, por causa dos arredondamentos e dos mínimos.
    recebe = centavos * 100 // 115 + 2
    while recebe > 0 and _preco_para_receber(recebe) > centavos:
        recebe -= 1
    return recebe * _CENTAVO
