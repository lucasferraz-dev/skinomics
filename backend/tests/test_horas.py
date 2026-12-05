from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

from app.coleta.horas import guardar_horas, ler_horas
from app.coleta.steam import PontoHistorico

AGORA = datetime(2026, 12, 4, 20, 0, tzinfo=UTC)


def _ponto(momento: str, preco: str, volume: int) -> PontoHistorico:
    return PontoHistorico(
        datetime.fromisoformat(momento).replace(tzinfo=UTC), Decimal(preco), volume
    )


def test_guarda_so_o_ultimo_mes_e_junta_com_o_que_ja_havia(tmp_path: Path) -> None:
    primeira = [
        _ponto("2026-10-01T01:00", "1.00", 50),  # ponto diário antigo: fica de fora
        _ponto("2026-11-20T13:00", "1.10", 3),
        _ponto("2026-12-04T18:00", "1.20", 4),
    ]
    assert guardar_horas(tmp_path, 730, 7, primeira, AGORA) == 2

    # Na coleta seguinte, a última hora foi corrigida e entrou uma hora nova.
    depois = datetime(2026, 12, 5, 20, 0, tzinfo=UTC)
    segunda = [_ponto("2026-12-04T18:00", "1.25", 6), _ponto("2026-12-05T09:00", "1.30", 2)]
    assert guardar_horas(tmp_path, 730, 7, segunda, depois) == 3

    assert ler_horas(tmp_path / "730" / "7.csv.gz") == {
        "2026-11-20T13:00:00+00:00": ("1.10", "3"),
        "2026-12-04T18:00:00+00:00": ("1.25", "6"),
        "2026-12-05T09:00:00+00:00": ("1.30", "2"),
    }


def test_sem_pontos_recentes_nao_cria_arquivo(tmp_path: Path) -> None:
    assert guardar_horas(tmp_path, 730, 7, [_ponto("2025-01-01T01:00", "1", 1)], AGORA) == 0
    assert not (tmp_path / "730").exists()
