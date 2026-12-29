from decimal import Decimal

import pytest

from app.servicos.taxa_steam import valor_liquido


@pytest.mark.parametrize(
    "preco,liquido",
    [
        ("0.02", "0"),  # Abaixo do menor preço da Steam não sobra nada.
        ("0.03", "0.01"),
        ("0.04", "0.02"),
        ("0.05", "0.03"),
        ("0.08", "0.06"),
        ("0.10", "0.08"),
        ("0.20", "0.18"),
        ("0.22", "0.19"),  # Preço que não existe: 0,19 custa 0,21 e 0,20 custa 0,23.
        ("1.15", "1.00"),
        ("100", "86.97"),
    ],
)
def test_valor_liquido(preco, liquido):
    assert valor_liquido(Decimal(preco)) == Decimal(liquido)
    assert valor_liquido(float(preco)) == Decimal(liquido)


def test_media_quebrada_vale_o_centavo_mais_proximo():
    assert valor_liquido(0.0949) == Decimal("0.07")
    assert valor_liquido(0.0951) == Decimal("0.08")


def test_e_o_maior_valor_que_cabe_no_preco():
    """Confere a conta direta contra a busca exaustiva, centavo a centavo."""

    def custa(recebe):
        return recebe + max(recebe * 5 // 100, 1) + max(recebe * 10 // 100, 1)

    for centavos in range(3, 3000):
        esperado = max(r for r in range(1, centavos) if custa(r) <= centavos)
        assert valor_liquido(Decimal(centavos) / 100) == Decimal(esperado) / 100
