import random
import threading
import time
from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.consultas import movimentos as consultas
from app.db.session import obter_sessao
from app.main import create_app
from app.models import Item, PrecoDiario
from app.servicos.movimentos import PontoDia, detectar_movimentos

HOJE = date(2026, 12, 26)


def _serie(precos, volumes=100, fim=HOJE, preenchidos=()):
    """Um ponto por dia terminando em `fim`; `preenchidos` são índices a partir do fim (0 = fim)."""
    n = len(precos)
    if isinstance(volumes, int):
        volumes = [volumes] * n
    return [
        PontoDia(
            fim - timedelta(days=n - 1 - i),
            preco,
            0 if n - 1 - i in preenchidos else volume,
            n - 1 - i in preenchidos,
        )
        for i, (preco, volume) in enumerate(zip(precos, volumes, strict=True))
    ]


def _oscilando(base=10.0, dias=95, amplitude=0.03, semente=1):
    sorteio = random.Random(semente)
    return [base * (1 + sorteio.uniform(-amplitude, amplitude)) for _ in range(dias)]


# --- a conta


def test_serie_vazia_parada_ou_oscilando_no_normal_nao_marca():
    assert detectar_movimentos([]) == []
    assert detectar_movimentos(_serie([10.0] * 95)) == []
    for semente in range(20):
        assert detectar_movimentos(_serie(_oscilando(semente=semente))) == []


def test_salto_de_preco_traz_os_numeros_que_o_explicam():
    precos = _oscilando()
    precos[-2:] = [10.0, 13.8]
    (m,) = detectar_movimentos(_serie(precos))
    assert (m.tipo, m.data, m.dias, m.antes, m.depois) == ("preco", HOJE, 1, 10.0, 13.8)
    assert m.variacao == pytest.approx(0.38)
    assert 0.02 < m.normal_ate < 0.07
    assert m.escore > 4
    assert m.dias_comparados == 90


def test_queda_tambem_marca():
    precos = _oscilando()
    precos[-2:] = [10.0, 6.0]
    (m,) = detectar_movimentos(_serie(precos))
    assert m.variacao == pytest.approx(-0.4)


def test_mad_zero_usa_o_piso_e_nao_divide_por_zero():
    (m,) = detectar_movimentos(_serie([10.0] * 94 + [12.0]))
    assert m.normal_ate == 0
    assert m.escore == pytest.approx(18.2, abs=0.1)
    # Estatisticamente enorme, mas pequeno em valor: não é notícia.
    assert detectar_movimentos(_serie([10.0] * 94 + [10.9])) == []


def test_mad_zero_com_saltos_de_vez_em_quando_nao_estranha_mais_um():
    # Parado na maioria dos dias, salta 20% a cada 8: o MAD é zero, mas isso é o normal dele.
    precos = [12.0 if i % 8 == 0 else 10.0 for i in range(95)]
    precos[-2:] = [10.0, 12.0]
    assert detectar_movimentos(_serie(precos)) == []


def test_tendencia_lenta_nao_marca_em_dia_nenhum():
    precos = [10 * 1.02**i for i in range(200)]
    volumes = [int(100 * 1.02**i) for i in range(200)]
    for fim in range(60, 201):
        assert detectar_movimentos(_serie(precos[:fim], volumes[:fim])) == []


def test_subida_espalhada_em_tres_dias_marca_na_janela_de_tres():
    precos = _oscilando(amplitude=0.02)
    precos[-4:] = [10.0, 10.9, 11.8, 12.8]
    (m,) = detectar_movimentos(_serie(precos))
    assert (m.dias, m.antes, m.depois) == (3, 10.0, 12.8)
    # O último dia sozinho já marcaria, mas é menos da metade da subida.
    precos[-4:] = [10.0, 11.5, 13.0, 15.0]
    (m,) = detectar_movimentos(_serie(precos))
    assert (m.dias, m.antes, m.depois) == (3, 10.0, 15.0)


def test_volta_ao_normal_depois_de_pico_de_um_dia_nao_e_queda():
    precos = _oscilando()
    precos[-3:] = [10.0, 15.0, 10.0]
    assert detectar_movimentos(_serie(precos)) == []


def test_historico_curto_nao_marca():
    assert detectar_movimentos(_serie([10.0] * 25 + [15.0], [100] * 25 + [900])) == []


def test_dias_preenchidos_e_buracos_nao_contam():
    # Último dia sem venda: o preço é repetido, não há o que marcar.
    assert detectar_movimentos(_serie([10.0] * 94 + [15.0], preenchidos={0})) == []
    # Véspera e três dias antes sem venda: não há variação de 1 nem de 3 dias entre dias reais.
    assert detectar_movimentos(_serie([10.0] * 94 + [15.0], preenchidos={1, 3})) == []
    # O mesmo quando o dia simplesmente não existe na série.
    pontos = [
        p
        for p in _serie([10.0] * 94 + [15.0])
        if p.data not in (HOJE - timedelta(days=1), HOJE - timedelta(days=3))
    ]
    assert detectar_movimentos(pontos) == []
    # Quase tudo preenchido: sem passado de verdade suficiente.
    assert detectar_movimentos(_serie([10.0] * 94 + [15.0], preenchidos=set(range(4, 80)))) == []


def test_poucas_vendas_nao_marcam_preco():
    assert detectar_movimentos(_serie([10.0] * 94 + [15.0], 3)) == []
    # Item que costuma vender bem, mas o preço do dia saiu de duas vendas.
    assert detectar_movimentos(_serie([10.0] * 94 + [15.0], [100] * 94 + [2])) == []


def test_item_barato_nao_marca_por_um_centavo_nem_no_piso():
    assert detectar_movimentos(_serie([0.05] * 94 + [0.06])) == []
    assert detectar_movimentos(_serie([0.03] * 94 + [0.09])) == []
    assert detectar_movimentos(_serie([0.09] * 94 + [0.03], [100] * 94 + [5000])) == []
    assert len(detectar_movimentos(_serie([0.08] * 94 + [0.14]))) == 1


def test_vendas_acima_do_normal_marcam_com_o_dia_tipico():
    volumes = [100 + (i % 7) * 10 for i in range(94)] + [900]
    (m,) = detectar_movimentos(_serie([10.0] * 95, volumes))
    assert (m.tipo, m.dias, m.antes, m.depois) == ("vendas", 1, 130, 900)
    assert m.normal_ate == 160
    assert m.variacao == pytest.approx(900 / 130 - 1)


def test_vendas_queda_pouco_volume_ou_menos_que_o_triplo_nao_marcam():
    parado = [10.0] * 95
    assert detectar_movimentos(_serie(parado, [500] * 94 + [20])) == []
    assert detectar_movimentos(_serie(parado, [2] * 94 + [60])) == []
    assert detectar_movimentos(_serie(parado, [6] * 94 + [40])) == []
    assert detectar_movimentos(_serie(parado, [100] * 94 + [250])) == []


def test_preco_e_vendas_juntos_dao_dois_movimentos_e_a_ordem_dos_pontos_nao_importa():
    pontos = _serie([10.0] * 94 + [15.0], [100] * 94 + [2000])
    esperado = detectar_movimentos(pontos)
    assert [m.tipo for m in esperado] == ["preco", "vendas"]
    assert detectar_movimentos(pontos[::-1]) == esperado


# --- a rota


@pytest.fixture(autouse=True)
def sem_cache():
    consultas.limpar_cache()
    yield
    consultas.limpar_cache()


@pytest.fixture
def ontem():
    return datetime.now(UTC).date() - timedelta(days=1)


@pytest.fixture
def adicionar(sessao, ontem):
    def _adicionar(nome, precos=None, volumes=100, appid=440, atraso=0, ativo=True, vespera=False):
        item = Item(appid=appid, market_hash_name=nome, nome=nome, ativo=ativo)
        sessao.add(item)
        sessao.flush()
        for p in _serie(precos or [10.0] * 95, volumes, ontem - timedelta(days=atraso)):
            coleta = p.data if vespera and p.data == ontem else p.data + timedelta(days=1)
            sessao.add(
                PrecoDiario(
                    item_id=item.id,
                    data=p.data,
                    preco=p.preco,
                    volume=p.volume,
                    preenchido=p.preenchido,
                    coletado_em=datetime.combine(coleta, datetime.min.time(), UTC),
                )
            )
        sessao.flush()
        return item

    return _adicionar


SALTO = [10.0] * 94 + [15.0]
MUITAS = [100] * 94 + [2000]


def test_rota_vazia_sem_dados(cliente):
    assert cliente.get("/movimentos").json() == {"jogos": [], "itens": [], "em_massa": []}


def test_rota_lista_filtra_e_explica(cliente, adicionar, ontem):
    adicionar("Parado")
    preco = adicionar("Preço", SALTO)
    vendas = adicionar("Vendas", volumes=MUITAS, appid=730)
    adicionar("Inativo", SALTO, ativo=False)
    dados = cliente.get("/movimentos").json()
    assert dados["jogos"] == [
        {"appid": 440, "data": ontem.isoformat(), "desatualizado": False, "avaliados": 2},
        {"appid": 730, "data": ontem.isoformat(), "desatualizado": False, "avaliados": 1},
    ]
    assert dados["em_massa"] == []
    assert not any(m["em_massa"] for m in dados["itens"])
    assert {(m["item_id"], m["tipo"]) for m in dados["itens"]} == {
        (preco.id, "preco"),
        (vendas.id, "vendas"),
    }
    escores = [m["escore"] for m in dados["itens"]]
    assert escores == sorted(escores, reverse=True)
    m = next(m for m in dados["itens"] if m["tipo"] == "preco")
    assert (m["antes"], m["depois"], m["variacao"], m["data"]) == (10, 15, 0.5, ontem.isoformat())
    assert m["serie"] == [10.0] * 29 + [15.0]

    def ids(consulta):
        return [m["item_id"] for m in cliente.get(f"/movimentos?{consulta}").json()["itens"]]

    assert ids("appid=440") == ids("tipo=preco") == [preco.id]
    assert ids("appid=730") == ids("tipo=vendas") == [vendas.id]
    assert ids("appid=730&tipo=preco") == []
    assert [j["appid"] for j in cliente.get("/movimentos?appid=730").json()["jogos"]] == [730]
    assert cliente.get("/movimentos?tipo=outro").status_code == 422


def test_item_atrasado_leva_a_propria_data_e_some_depois_de_tres_dias(cliente, adicionar, ontem):
    for i in range(8):
        adicionar(f"Em dia {i}")
    atrasado = adicionar("Um dia atrás", SALTO, atraso=1)
    adicionar("Muito atrás", SALTO, atraso=4)
    dados = cliente.get("/movimentos").json()
    assert dados["jogos"][0]["data"] == ontem.isoformat()
    assert [(m["item_id"], m["data"]) for m in dados["itens"]] == [
        (atrasado.id, (ontem - timedelta(days=1)).isoformat())
    ]


def test_coleta_parada_mostra_o_ultimo_dia_com_a_data_e_avisa(cliente, adicionar, ontem):
    adicionar("Salto", SALTO, atraso=5)
    dados = cliente.get("/movimentos").json()
    (jogo,) = dados["jogos"]
    assert jogo["data"] == (ontem - timedelta(days=5)).isoformat()
    assert jogo["desatualizado"] is True
    assert len(dados["itens"]) == 1


def test_dia_parcial_nao_conta(cliente, adicionar):
    adicionar("Coletado antes de o dia acabar", SALTO, vespera=True)
    assert cliente.get("/movimentos").json()["itens"] == []


def test_dia_em_que_o_mercado_todo_muda_avisa_e_marca_cada_item(cliente, adicionar, ontem):
    for i in range(12):
        adicionar(f"Todos {i}", SALTO)
    sozinho = adicionar("Só ele", SALTO, appid=730)
    dados = cliente.get("/movimentos").json()
    # Todos seguem na resposta (a página do item precisa deles); a tela é que lista só os maiores.
    assert len(dados["itens"]) == 13
    assert [m["item_id"] for m in dados["itens"] if not m["em_massa"]] == [sozinho.id]
    assert dados["em_massa"] == [
        {"appid": 440, "tipo": "preco", "data": ontem.isoformat(), "itens": 12, "avaliados": 12}
    ]
    assert cliente.get("/movimentos?appid=730").json()["em_massa"] == []
    assert cliente.get("/movimentos?tipo=vendas").json()["em_massa"] == []


@pytest.mark.parametrize(
    ("itens", "avaliados", "esperado"),
    [(9, 30, False), (10, 30, True), (29, 300, False), (30, 300, True)],
)
def test_limites_do_movimento_em_massa(itens, avaliados, esperado):
    assert consultas.em_massa(itens, avaliados) is esperado


def test_dia_do_jogo_espera_a_maioria_e_nao_trava():
    novo, velho = HOJE, HOJE - timedelta(days=1)
    assert consultas.dia_do_jogo([novo]) == novo
    assert consultas.dia_do_jogo([novo] * 79 + [velho] * 21) == velho
    assert consultas.dia_do_jogo([novo] * 80 + [velho] * 20) == novo
    # 30% dos itens nunca mais atualizam: saem da conta depois de uma semana.
    abandonado = HOJE - timedelta(days=60)
    assert consultas.dia_do_jogo([novo] * 70 + [abandonado] * 30) == novo
    assert consultas.dia_do_jogo([novo] * 10 + [velho] * 60 + [abandonado] * 30) == velho
    # Volta depois de semanas sem coleta: os primeiros itens não levam o jogo junto.
    parado = HOJE - timedelta(days=20)
    assert consultas.dia_do_jogo([novo] * 10 + [parado] * 90) == parado


def test_coleta_pela_metade_mantem_o_dia_anterior_so_naquele_jogo(cliente, adicionar, ontem):
    # O mercado inteiro do CS2 saltou ontem, mas só 4 dos 10 itens foram coletados até agora.
    for i in range(4):
        adicionar(f"Já coletado {i}", SALTO, appid=730)
    faltam = [adicionar(f"Falta {i}", appid=730, atraso=1) for i in range(6)]
    tf2 = adicionar("TF2 completo", SALTO)
    dados = cliente.get("/movimentos").json()
    assert {j["appid"]: j["data"] for j in dados["jogos"]} == {
        440: ontem.isoformat(),
        730: (ontem - timedelta(days=1)).isoformat(),
    }
    assert [m["item_id"] for m in dados["itens"]] == [tf2.id]
    for i in range(10):
        adicionar(f"Chegou {i}", SALTO, appid=730)
    consultas.limpar_cache()
    dados = cliente.get("/movimentos?appid=730").json()
    assert dados["jogos"][0]["data"] < ontem.isoformat()  # 14 de 20 ainda não bastam
    for i in range(10):
        adicionar(f"Chegou depois {i}", SALTO, appid=730)
    consultas.limpar_cache()
    dados = cliente.get("/movimentos?appid=730").json()
    assert dados["jogos"][0]["data"] == ontem.isoformat()
    assert dados["em_massa"][0]["itens"] == 24
    assert faltam[0].id not in {m["item_id"] for m in dados["itens"]}


def test_conta_demorada_nao_prende_as_conexoes_das_outras_rotas(conexao, monkeypatch):
    """Pool de 2 conexões, 8 pedidos esperando a mesma conta: outra rota ainda consegue o banco."""
    engine = create_engine(conexao.engine.url, pool_size=2, max_overflow=0, pool_timeout=2)
    comecou, liberar = threading.Event(), threading.Event()
    contas, chegaram, respostas = [], [], []

    def dia(sessao, ontem):
        sessao.execute(text("select 1"))
        chegaram.append(1)
        return HOJE, 1

    def calcular(sessao, ontem):
        sessao.execute(text("select 1"))
        contas.append(1)
        comecou.set()
        assert liberar.wait(20)
        return consultas.Movimentos(jogos=[], itens=[], em_massa=[])

    monkeypatch.setattr(consultas, "_dia_mais_recente", dia)
    monkeypatch.setattr(consultas, "_calcular", calcular)

    def sessao_do_pool():
        with Session(engine) as s:
            yield s

    app = create_app()
    app.dependency_overrides[obter_sessao] = sessao_do_pool
    with TestClient(app) as cliente:
        pedidos = [
            threading.Thread(
                target=lambda: respostas.append(cliente.get("/movimentos").status_code)
            )
            for _ in range(8)
        ]
        try:
            for pedido in pedidos:
                pedido.start()
            assert comecou.wait(10)
            prazo = time.monotonic() + 10
            while len(chegaram) < 8 and time.monotonic() < prazo:
                time.sleep(0.01)
            assert len(chegaram) == 8
            assert cliente.get("/itens").status_code == 200
        finally:
            liberar.set()
            for pedido in pedidos:
                pedido.join(20)
    engine.dispose()
    assert respostas == [200] * 8
    assert len(contas) == 1


def test_cache_so_refaz_a_conta_quando_o_dia_ganha_itens_e_passou_o_intervalo(
    cliente, adicionar, monkeypatch
):
    contas = []
    original = consultas._calcular
    monkeypatch.setattr(consultas, "_calcular", lambda *a: contas.append(1) or original(*a))
    agora = [1000.0]
    monkeypatch.setattr(consultas, "monotonic", lambda: agora[0])
    adicionar("Primeiro", SALTO)
    for consulta in ("", "?appid=730", "?tipo=preco"):
        cliente.get(f"/movimentos{consulta}")
    assert len(contas) == 1
    adicionar("Chegou depois", SALTO)
    assert len(cliente.get("/movimentos").json()["itens"]) == 1
    agora[0] += consultas.INTERVALO_MINIMO_S
    assert len(cliente.get("/movimentos").json()["itens"]) == 2
    assert len(contas) == 2
    agora[0] += consultas.VALIDADE_S
    cliente.get("/movimentos")
    assert len(contas) == 3
