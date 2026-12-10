from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest

from app.consultas.placar import direcao
from app.models import ExecucaoPrevisao, Item, ModeloVersao, PrecoDiario, Previsao

BASE = date(2026, 11, 20)


def _modelo(sessao, horizonte=7, appid=440):
    modelo = ModeloVersao(
        id=str(uuid4()),
        appid=appid,
        nome="teste",
        horizonte=horizonte,
        meia_janela=2,
        artefato="teste/model.joblib",
        sha256=uuid4().hex * 2,
        metadados={},
    )
    sessao.add(modelo)
    sessao.flush()
    execucao = ExecucaoPrevisao(
        id=str(uuid4()), modelo_id=modelo.id, data_limite=BASE, status="sucesso"
    )
    sessao.add(execucao)
    sessao.flush()
    return modelo, execucao


def _prever(sessao, modelo, execucao, nome, base, previsto, real, faixa=None, appid=440):
    item = Item(appid=appid, market_hash_name=nome, nome=nome)
    sessao.add(item)
    sessao.flush()
    inferior, superior = faixa or (None, None)
    sessao.add(
        Previsao(
            item_id=item.id,
            modelo_id=modelo.id,
            data_base=BASE,
            preco_base=base,
            preco_previsto=previsto,
            intervalo_inferior=inferior,
            intervalo_superior=superior,
            nivel_confianca=Decimal("0.8") if faixa else None,
            historico_curto=False,
            execucao_id=execucao.id,
        )
    )
    if real is not None:
        sessao.add(
            PrecoDiario(
                item_id=item.id,
                data=BASE + timedelta(days=modelo.horizonte),
                preco=real,
                volume=10,
                preenchido=False,
            )
        )
    sessao.flush()
    return item


@pytest.mark.parametrize(
    ("de", "para", "esperado"), [(10, 10.5, 1), (10, 9.5, -1), (10, 10.05, 0), (10, 9.95, 0)]
)
def test_direcao_com_margem_de_um_por_cento(de, para, esperado):
    assert direcao(de, para) == esperado


def test_placar_confere_direcao_e_faixa(cliente, sessao):
    modelo, execucao = _modelo(sessao)
    _prever(sessao, modelo, execucao, "Acerta", 10, 11, 12, faixa=(9, 13))
    _prever(sessao, modelo, execucao, "Erra", 10, 11, 8, faixa=(9, 13))
    _prever(sessao, modelo, execucao, "Sem faixa", 10, 10, 10.02)

    corpo = cliente.get("/placar", params={"horizonte": 7}).json()

    assert corpo["total"] == 3
    assert corpo["acertos_direcao"] == 2
    assert (corpo["com_faixa"], corpo["dentro_da_faixa"]) == (2, 1)
    assert corpo["rodadas"] == [
        {
            "data_base": BASE.isoformat(),
            "total": 3,
            "acertos": 2,
            "com_faixa": 2,
            "dentro_da_faixa": 1,
        }
    ]
    por_nome = {c["nome"]: c for c in corpo["conferidas"]}
    assert por_nome["Erra"]["acertou_direcao"] is False
    assert por_nome["Erra"]["direcao_real"] == -1
    assert por_nome["Sem faixa"]["dentro_da_faixa"] is None
    assert por_nome["Acerta"]["data_alvo"] == (BASE + timedelta(days=7)).isoformat()


def test_placar_deixa_de_fora_piso_sem_preco_real_e_outro_horizonte(cliente, sessao):
    modelo, execucao = _modelo(sessao)
    quinzena, execucao15 = _modelo(sessao, horizonte=15)
    _prever(sessao, modelo, execucao, "No piso", 0.03, 0.03, 0.03)
    _prever(sessao, modelo, execucao, "Ainda não venceu", 10, 11, None)
    _prever(sessao, quinzena, execucao15, "Quinze dias", 10, 11, 12)

    assert cliente.get("/placar", params={"horizonte": 7}).json()["total"] == 0
    assert cliente.get("/placar", params={"horizonte": 15}).json()["total"] == 1


def test_placar_filtra_jogo_e_vale_a_ultima_previsao_do_dia(cliente, sessao):
    tf2, execucao_tf2 = _modelo(sessao)
    cs2, execucao_cs2 = _modelo(sessao, appid=730)
    item = _prever(sessao, tf2, execucao_tf2, "TF2", 10, 11, 12)
    _prever(sessao, cs2, execucao_cs2, "AK-47 | Redline", 10, 9, 8, appid=730)
    # Modelo trocado no meio do dia: a previsão mais nova do mesmo item é a que conta.
    novo, execucao_novo = _modelo(sessao)
    sessao.add(
        Previsao(
            item_id=item.id,
            modelo_id=novo.id,
            data_base=BASE,
            preco_base=10,
            preco_previsto=9,
            historico_curto=False,
            execucao_id=execucao_novo.id,
            # Na transação do teste o now() é o mesmo para todas; aqui ela é mais nova de fato.
            gerada_em=datetime(2030, 1, 1, tzinfo=UTC),
        )
    )
    sessao.flush()

    tudo = cliente.get("/placar").json()
    assert tudo["total"] == 2
    so_tf2 = cliente.get("/placar", params={"appid": 440}).json()
    assert so_tf2["total"] == 1
    assert so_tf2["conferidas"][0]["preco_previsto"] == 9
    assert so_tf2["acertos_direcao"] == 0
    assert cliente.get("/placar", params={"appid": 730}).json()["acertos_direcao"] == 1
