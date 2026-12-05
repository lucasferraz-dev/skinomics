"""Imagem dos itens do CS2 que estão sem, tirada do catálogo público CSGO-API (ByMykel).

Uso, dentro de backend/:
    uv run python -m app.coleta.icones_cs2

O histórico da Steam não traz imagem, e buscá-la na página de cada item custa um pedido à Steam
por item (seis horas para uns 500 itens, pesando no limite de 429). O CSGO-API traz skins, caixas
e adesivos do jogo inteiro em poucos arquivos JSON no GitHub, com a mesma imagem da Steam. Quem não
estiver lá (algumas cápsulas de adesivo, por exemplo) continua sem imagem até a coleta diária
buscá-la na Steam.
"""

import argparse
import logging

import httpx2 as httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.coleta.steam import CS2
from app.db.session import SessionLocal
from app.models import Item

URL = "https://raw.githubusercontent.com/ByMykel/CSGO-API/main/public/api/en/{arquivo}.json"
ARQUIVOS = ("skins_not_grouped", "crates", "stickers")
# Mesmo endereço das imagens que a coleta tira da Steam; o CSGO-API usa o espelho da Akamai.
IMAGENS = "https://community.cloudflare.steamstatic.com/economy/image/"
_PREFIXOS = (
    "https://community.akamai.steamstatic.com/economy/image/",
    "https://community.cloudflare.steamstatic.com/economy/image/",
    "https://steamcommunity-a.akamaihd.net/economy/image/",
)

log = logging.getLogger(__name__)


def extrair_imagens(entradas: list) -> dict[str, str]:
    """market_hash_name → URL da imagem, só das entradas com imagem da Steam."""
    imagens: dict[str, str] = {}
    for entrada in entradas:
        if not isinstance(entrada, dict):
            continue
        nome, imagem = entrada.get("market_hash_name"), entrada.get("image")
        if not isinstance(nome, str) or not isinstance(imagem, str):
            continue
        for prefixo in _PREFIXOS:
            if imagem.startswith(prefixo):
                imagens[nome] = IMAGENS + imagem.removeprefix(prefixo)
                break
    return imagens


def baixar_imagens(cliente: httpx.Client) -> dict[str, str]:
    imagens: dict[str, str] = {}
    for arquivo in ARQUIVOS:
        resposta = cliente.get(URL.format(arquivo=arquivo))
        resposta.raise_for_status()
        imagens.update(extrair_imagens(resposta.json()))
    return imagens


def completar_icones(sessao: Session, imagens: dict[str, str]) -> tuple[int, list[str]]:
    """Põe imagem em quem está sem; devolve quantos ganharam e os nomes que seguem sem."""
    sem_imagem = sessao.scalars(
        select(Item).where(Item.appid == CS2, Item.icon_url.is_(None)).order_by(Item.id)
    ).all()
    faltando = []
    for item in sem_imagem:
        if imagem := imagens.get(item.market_hash_name):
            item.icon_url = imagem
        else:
            faltando.append(item.market_hash_name)
    sessao.commit()
    return len(sem_imagem) - len(faltando), faltando


def main() -> None:
    argparse.ArgumentParser(description=__doc__.splitlines()[0]).parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")
    with httpx.Client(timeout=120, follow_redirects=True) as cliente, SessionLocal() as sessao:
        imagens = baixar_imagens(cliente)
        ganharam, faltando = completar_icones(sessao, imagens)
    print(f"{ganharam} itens ganharam imagem; {len(faltando)} seguem sem.")
    for nome in faltando:
        print(f"  sem imagem no CSGO-API: {nome}")


if __name__ == "__main__":
    main()
