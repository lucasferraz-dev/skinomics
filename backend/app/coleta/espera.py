"""Históricos já baixados da Steam que ainda não foram para o banco, guardados no PC.

A coleta leva horas (um pedido a cada 30 s) e o Neon gratuito cobra pelo tempo acordado: gravar
item por item deixava o banco ligado a coleta inteira. Aqui cada item baixado vira um arquivo, e o
banco só abre no fim, para receber tudo de uma vez. Se o processo morrer ou o banco estiver
fora do ar, os arquivos ficam e a próxima execução os envia.

Um arquivo por item: `<pasta>/<appid>/<hash do nome>.json.gz`.
"""

import gzip
import hashlib
import json
import logging
import os
import zlib
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path

from app.coleta.steam import PontoHistorico

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class HistoricoBaixado:
    market_hash_name: str
    # Só vale se o item ainda não existir no catálogo: os de treino entram inativos.
    ativo: bool
    baixado_em: datetime
    pontos: list[PontoHistorico]


def pasta_padrao() -> Path:
    base = os.environ.get("LOCALAPPDATA") or Path.home() / ".local" / "share"
    return Path(base) / "Skinomics" / "espera"


def guardar(pasta: Path, appid: int, historico: HistoricoBaixado) -> None:
    """Guarda o histórico do item; um mais antigo do mesmo item é trocado por ele."""
    corpo = {
        "nome": historico.market_hash_name,
        "ativo": historico.ativo,
        "baixado_em": historico.baixado_em.isoformat(),
        "pontos": [(p.momento.isoformat(), str(p.preco), p.volume) for p in historico.pontos],
    }
    arquivo = _arquivo(pasta, appid, historico.market_hash_name)
    arquivo.parent.mkdir(parents=True, exist_ok=True)
    # Troca atômica: um PC desligado no meio não deixa arquivo pela metade.
    temporario = arquivo.with_suffix(".tmp")
    temporario.write_bytes(gzip.compress(json.dumps(corpo).encode("utf-8")))
    temporario.replace(arquivo)


def arquivos(pasta: Path, appid: int) -> list[Path]:
    return sorted((pasta / str(appid)).glob("*.json.gz"))


def ler(arquivo: Path) -> HistoricoBaixado | None:
    """O histórico do arquivo, ou None se ele sumiu ou está estragado (aí é posto de lado)."""
    try:
        corpo = json.loads(gzip.decompress(arquivo.read_bytes()))
        return HistoricoBaixado(
            market_hash_name=corpo["nome"],
            ativo=corpo["ativo"],
            baixado_em=datetime.fromisoformat(corpo["baixado_em"]),
            pontos=[
                PontoHistorico(datetime.fromisoformat(momento), Decimal(preco), volume)
                for momento, preco, volume in corpo["pontos"]
            ],
        )
    except FileNotFoundError:
        return None
    except (OSError, EOFError, zlib.error, ValueError, KeyError, TypeError, InvalidOperation) as e:
        log.warning("%s estragado, posto de lado: %s", arquivo.name, e)
        arquivo.replace(arquivo.with_suffix(".ruim"))
        return None


def baixados_no_dia(pasta: Path, appid: int, dia: date) -> set[str]:
    """Nomes que já têm arquivo baixado em `dia` (UTC): pedir de novo à Steam não traria nada."""
    historicos = (ler(arquivo) for arquivo in arquivos(pasta, appid))
    return {
        h.market_hash_name for h in historicos if h and h.baixado_em.astimezone(UTC).date() == dia
    }


def apagar(enviados: Sequence[Path]) -> None:
    for arquivo in enviados:
        arquivo.unlink(missing_ok=True)


def _arquivo(pasta: Path, appid: int, nome: str) -> Path:
    # O nome do item tem caracteres que o Windows não aceita em arquivo (|, :, ★).
    codigo = hashlib.sha256(nome.encode("utf-8")).hexdigest()[:24]
    return pasta / str(appid) / f"{codigo}.json.gz"
