from sqlalchemy import select
from sqlalchemy.orm import Session

from app.coleta.gravacao import ItemCatalogo, gravar_itens
from app.coleta.icones_cs2 import IMAGENS, completar_icones, extrair_imagens, extrair_raridades
from app.coleta.steam import CS2, TF2
from app.models import Item

AKAMAI = "https://community.akamai.steamstatic.com/economy/image/"


def test_extrai_a_imagem_no_endereco_da_steam_e_ignora_o_resto() -> None:
    entradas = [
        {"market_hash_name": "Chroma Case", "image": AKAMAI + "abc"},
        {"market_hash_name": "Sem imagem"},
        {"market_hash_name": "Outro site", "image": "https://exemplo.com/x.png"},
        "lixo",
        {"name": "Sem nome de mercado", "image": AKAMAI + "def"},
    ]

    assert extrair_imagens(entradas) == {"Chroma Case": IMAGENS + "abc"}


def test_completa_so_quem_esta_sem_e_so_do_cs2(sessao: Session) -> None:
    ids = gravar_itens(
        sessao,
        [
            ItemCatalogo(CS2, "Chroma Case", "Chroma Case", ativo=False),
            ItemCatalogo(CS2, "Cápsula rara", "Cápsula rara", ativo=False),
            ItemCatalogo(CS2, "Já tem", "Já tem", icon_url=IMAGENS + "antiga"),
            ItemCatalogo(TF2, "Chroma Case", "Chroma Case"),
        ],
    )
    sessao.commit()
    imagens = {"Chroma Case": IMAGENS + "abc", "Já tem": IMAGENS + "nova"}

    ganharam, faltando = completar_icones(sessao, imagens)

    assert (ganharam, faltando) == (1, ["Cápsula rara"])
    icones = dict(sessao.execute(select(Item.id, Item.icon_url)).all())
    assert icones[ids[(CS2, "Chroma Case")]] == IMAGENS + "abc"
    assert icones[ids[(CS2, "Já tem")]] == IMAGENS + "antiga"
    assert icones[ids[(TF2, "Chroma Case")]] is None


def test_extrai_a_cor_da_raridade_em_minusculas_e_ignora_o_resto() -> None:
    entradas = [
        {"market_hash_name": "AK-47 | Redline (Field-Tested)", "rarity": {"color": "#D32CE6"}},
        {"market_hash_name": "Sem raridade"},
        {"market_hash_name": "Cor estranha", "rarity": {"color": "roxo"}},
        "lixo",
    ]

    assert extrair_raridades(entradas) == {"AK-47 | Redline (Field-Tested)": "#d32ce6"}
