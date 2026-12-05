"""Foto diária dos preços do CS2 na Buff163, CSFloat e Skinport.

Uso, dentro de backend/:
    uv run python -m app.coleta.precos_externos [--mercados buff163 csfloat skinport] [--pasta DIR]

A fonte são os arquivos públicos do CSGO Trader (prices.csgotrader.app), que trazem o mercado
inteiro do CS2 (uns 49 mil itens) num pedido por mercado: menor anúncio de venda e maior ordem de
compra, em USD. Não tem histórico, só o preço de agora; por isso a coleta roda todo dia e a série
cresce aos poucos. Não usa a Steam, então não pesa no limite de 429.

No banco entram só os itens do CS2 que já estão no catálogo (os do site e os de treino), para caber
no Neon gratuito. O arquivo inteiro de cada mercado fica compactado em `--pasta` (padrão
%LOCALAPPDATA%/Skinomics/externo), guardado para o catálogo maior.

Código de saída: 0 todos os mercados gravados; 1 algum mercado falhou (os outros ficam gravados).
"""

import argparse
import gzip
import json
import logging
import os
import sys
from collections.abc import Sequence
from datetime import UTC, date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path

import httpx2 as httpx
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.coleta.steam import CS2
from app.db.session import SessionLocal
from app.models import Item, PrecoExterno
from app.models.preco_externo import MERCADOS_EXTERNOS

URL = "https://prices.csgotrader.app/latest/{mercado}.json"

Precos = dict[str, tuple[Decimal | None, Decimal | None]]


def _valor(campo: object) -> Decimal | None:
    """Preço positivo de um campo que vem como número ou como {"price": número}."""
    if isinstance(campo, dict):
        campo = campo.get("price")
    if isinstance(campo, bool) or not isinstance(campo, int | float | str):
        return None
    try:
        valor = Decimal(str(campo))
    except InvalidOperation:
        return None
    return valor if valor.is_finite() and valor > 0 else None


def extrair_precos(dados: dict) -> Precos:
    """Nome do item → (menor anúncio, maior ordem de compra), sem os itens sem preço nenhum."""
    precos: Precos = {}
    for nome, campos in dados.items():
        if not isinstance(campos, dict):
            continue
        menor = _valor(campos.get("starting_at"))
        oferta = _valor(campos.get("highest_order"))
        if menor is not None or oferta is not None:
            precos[nome] = (menor, oferta)
    return precos


def gravar_precos_externos(sessao: Session, mercado: str, dia: date, precos: Precos) -> int:
    """Grava a foto do dia dos itens do CS2 do catálogo; rodar de novo no mesmo dia sobrescreve."""
    ids = dict(
        sessao.execute(select(Item.market_hash_name, Item.id).where(Item.appid == CS2)).all()
    )
    linhas = [
        {
            "item_id": ids[nome],
            "mercado": mercado,
            "data": dia,
            "menor_preco": menor,
            "maior_oferta": oferta,
        }
        for nome, (menor, oferta) in precos.items()
        if nome in ids
    ]
    if linhas:
        comando = insert(PrecoExterno).values(linhas)
        sessao.execute(
            comando.on_conflict_do_update(
                index_elements=["item_id", "mercado", "data"],
                set_={
                    "menor_preco": comando.excluded.menor_preco,
                    "maior_oferta": comando.excluded.maior_oferta,
                    "coletado_em": datetime.now(UTC),
                },
            )
        )
    sessao.commit()
    return len(linhas)


def baixar(cliente: httpx.Client, mercado: str) -> bytes:
    resposta = cliente.get(URL.format(mercado=mercado))
    resposta.raise_for_status()
    return resposta.content


def arquivar(pasta: Path, mercado: str, dia: date, conteudo: bytes) -> Path:
    destino = pasta / dia.isoformat() / f"{mercado}.json.gz"
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_bytes(gzip.compress(conteudo))
    return destino


def reimportar(pasta: Path, mercados: Sequence[str]) -> int:
    """Grava no banco os dias guardados em `pasta` (por exemplo, os coletados com --sem-banco)."""
    with SessionLocal() as sessao:
        for arquivo in sorted(pasta.glob("*/*.json.gz")):
            mercado = arquivo.name.removesuffix(".json.gz")
            if mercado not in mercados:
                continue
            dia = date.fromisoformat(arquivo.parent.name)
            precos = extrair_precos(json.loads(gzip.decompress(arquivo.read_bytes())))
            gravados = gravar_precos_externos(sessao, mercado, dia, precos)
            print(f"{dia} {mercado}: {gravados} do catálogo gravados.", flush=True)
    return 0


def _pasta_padrao() -> Path:
    base = os.environ.get("LOCALAPPDATA") or Path.home() / ".local" / "share"
    return Path(base) / "Skinomics" / "externo"


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--mercados", nargs="+", choices=MERCADOS_EXTERNOS, default=list(MERCADOS_EXTERNOS)
    )
    parser.add_argument("--pasta", type=Path, default=_pasta_padrao())
    modo = parser.add_mutually_exclusive_group()
    modo.add_argument("--sem-banco", action="store_true", help="só baixa e guarda os arquivos")
    modo.add_argument(
        "--reimportar",
        action="store_true",
        help="não baixa nada: grava no banco todos os dias já guardados em --pasta",
    )
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")

    if args.reimportar:
        return reimportar(args.pasta, args.mercados)
    dia = datetime.now(UTC).date()
    falhas = 0
    with httpx.Client(timeout=60) as cliente, SessionLocal() as sessao:
        for mercado in args.mercados:
            try:
                conteudo = baixar(cliente, mercado)
                precos = extrair_precos(json.loads(conteudo))
                arquivar(args.pasta, mercado, dia, conteudo)
                if args.sem_banco:
                    print(f"{mercado}: {len(precos)} itens guardados em {args.pasta}.", flush=True)
                    continue
                gravados = gravar_precos_externos(sessao, mercado, dia, precos)
            except Exception as erro:  # um mercado fora do ar não impede os outros
                sessao.rollback()
                falhas += 1
                print(f"{mercado}: falhou ({erro})", flush=True)
                continue
            print(
                f"{mercado}: {len(precos)} itens no arquivo, {gravados} do catálogo gravados.",
                flush=True,
            )
    return 1 if falhas else 0


if __name__ == "__main__":
    sys.exit(main())
