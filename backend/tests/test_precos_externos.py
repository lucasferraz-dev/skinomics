from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.coleta.gravacao import ItemCatalogo, gravar_itens
from app.coleta.precos_externos import extrair_precos, gravar_precos_externos
from app.models import PrecoExterno

CAIXA = "CS20 Case"
FACA = "★ Karambit | Tiger Tooth (Factory New)"


def test_extrai_os_formatos_de_cada_mercado() -> None:
    buff = {
        CAIXA: {"starting_at": {"price": 0.47}, "highest_order": {"price": 0.45}},
        FACA: {"starting_at": {"price": 607.75}, "highest_order": {"price": None}},
        "Sem preço": {"starting_at": {"price": None}, "highest_order": {"price": 0}},
    }
    skinport = {CAIXA: {"starting_at": 0.44, "suggested_price": None}, "Lixo": "x"}

    assert extrair_precos(buff) == {
        CAIXA: (Decimal("0.47"), Decimal("0.45")),
        FACA: (Decimal("607.75"), None),
    }
    assert extrair_precos(skinport) == {CAIXA: (Decimal("0.44"), None)}


def test_grava_so_itens_do_cs2_no_catalogo_e_sobrescreve_o_dia(sessao: Session) -> None:
    ids = gravar_itens(sessao, [ItemCatalogo(730, CAIXA, CAIXA), ItemCatalogo(440, FACA, FACA)])
    id_caixa = ids[(730, CAIXA)]
    dia = date(2026, 12, 4)
    precos = {CAIXA: (Decimal("0.47"), Decimal("0.45")), FACA: (Decimal("607"), None)}

    assert gravar_precos_externos(sessao, "buff163", dia, precos) == 1
    assert gravar_precos_externos(sessao, "buff163", dia, {CAIXA: (Decimal("0.50"), None)}) == 1

    linhas = sessao.scalars(select(PrecoExterno)).all()
    assert [(p.item_id, p.mercado, p.data, p.menor_preco, p.maior_oferta) for p in linhas] == [
        (id_caixa, "buff163", dia, Decimal("0.5000"), None)
    ]
