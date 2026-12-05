"""Pontos por hora do `pricehistory` da Steam, guardados no PC para o modelo.

A Steam devolve um ponto por hora no último mês e um por dia antes disso. A série do banco junta
tudo por dia; aqui ficam os pontos por hora do último mês, que chegam de graça no mesmo pedido.
Cada coleta junta os pontos novos aos que já estavam no arquivo do item, então a série por hora
cresce enquanto o item for coletado pelo menos uma vez por mês.

Ficam fora do banco de propósito: uns 720 pontos por item por mês não cabem no Neon gratuito, e
o treino roda no PC. Um arquivo por item: `<pasta>/<appid>/<item_id>.csv.gz`, com as colunas
`momento` (ISO 8601, UTC), `preco` (USD) e `volume`.
"""

import csv
import gzip
import io
import os
from collections.abc import Sequence
from datetime import datetime, timedelta
from pathlib import Path

from app.coleta.steam import PontoHistorico

# Um pouco mais que um mês, para não perder a borda do período por hora.
JANELA_POR_HORA = timedelta(days=31)
COLUNAS = ("momento", "preco", "volume")


def pasta_padrao() -> Path:
    base = os.environ.get("LOCALAPPDATA") or Path.home() / ".local" / "share"
    return Path(base) / "Skinomics" / "horas"


def ler_horas(arquivo: Path) -> dict[str, tuple[str, str]]:
    if not arquivo.exists():
        return {}
    with gzip.open(arquivo, "rt", encoding="utf-8", newline="") as entrada:
        linhas = csv.DictReader(entrada)
        return {linha["momento"]: (linha["preco"], linha["volume"]) for linha in linhas}


def guardar_horas(
    pasta: Path, appid: int, item_id: int, pontos: Sequence[PontoHistorico], agora: datetime
) -> int:
    """Junta os pontos do último mês ao arquivo do item; devolve quantos pontos ele tem agora.

    Um momento que já estava no arquivo fica com o valor novo (a Steam pode corrigir a última hora).
    """
    inicio = agora - JANELA_POR_HORA
    novos = {
        p.momento.isoformat(): (str(p.preco), str(p.volume)) for p in pontos if p.momento >= inicio
    }
    if not novos:
        return 0
    arquivo = pasta / str(appid) / f"{item_id}.csv.gz"
    juntos = ler_horas(arquivo) | novos
    saida = io.StringIO(newline="")
    escritor = csv.writer(saida, lineterminator="\n")
    escritor.writerow(COLUNAS)
    escritor.writerows((momento, *juntos[momento]) for momento in sorted(juntos))
    arquivo.parent.mkdir(parents=True, exist_ok=True)
    temporario = arquivo.with_suffix(".tmp")
    temporario.write_bytes(gzip.compress(saida.getvalue().encode("utf-8")))
    temporario.replace(arquivo)
    return len(juntos)
