from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from threading import Barrier
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Connection, delete, event, func, select, text
from sqlalchemy.orm import Session

from app.api.auth import COOKIE_SESSAO, exigir_usuario
from app.auth import sessoes
from app.consultas import alertas, meus_itens
from app.db.base import Base
from app.models import (
    Alerta,
    CondicaoAlerta,
    ExecucaoPrevisao,
    Item,
    ItemAcompanhado,
    ModeloAtivo,
    ModeloVersao,
    Posicao,
    PrecoDiario,
    Previsao,
    SessaoLogin,
    Usuario,
)
from app.servicos.posicoes import preco_de_equilibrio
from app.servicos.taxa_steam import valor_liquido

HOJE = datetime.now(UTC).date()
ONTEM = HOJE - timedelta(days=1)
EU = 76561197960287930
OUTRA = 76561197960287931


def _item(
    sessao: Session,
    nome: str,
    preco: str | None,
    *,
    dia: date = ONTEM,
    volume: int = 500,
    preenchido: bool = False,
) -> Item:
    item = Item(appid=440, market_hash_name=nome, nome=nome)
    sessao.add(item)
    sessao.flush()
    if preco is not None:
        _preco(sessao, item, preco, dia=dia, volume=volume, preenchido=preenchido)
    return item


def _preco(
    sessao: Session, item: Item, preco: str, *, dia: date, volume: int, preenchido: bool
) -> None:
    sessao.add(
        PrecoDiario(
            item_id=item.id, data=dia, preco=Decimal(preco), volume=volume, preenchido=preenchido
        )
    )
    sessao.flush()


def _entrar(cliente: TestClient, sessao: Session, steam_id: int) -> None:
    cliente.cookies.set(COOKIE_SESSAO, sessoes.entrar(sessao, steam_id, None, dias=1))


def _usuario(sessao: Session, steam_id: int) -> Usuario:
    return sessao.scalars(select(Usuario).where(Usuario.steam_id == steam_id)).one()


@pytest.fixture
def logado(cliente: TestClient, sessao: Session) -> TestClient:
    _entrar(cliente, sessao, EU)
    return cliente


@pytest.fixture
def key(sessao: Session) -> Item:
    return _item(sessao, "Mann Co. Supply Crate Key", "2.30")


def _corpo(item: Item | None = None, **mudancas: object) -> dict:
    corpo: dict = {"quantidade": 1, "valor_pago": 1.0, "moeda": "USD"}
    if item is not None:
        corpo["item_id"] = item.id
    return corpo | mudancas


def _comprar(cliente: TestClient, item: Item, **mudancas: object) -> dict:
    resposta = cliente.post("/meus-itens", json=_corpo(item, **mudancas))
    assert resposta.status_code == 201, resposta.text
    return resposta.json()


def _prever(
    sessao: Session, item: Item, *, base: date = ONTEM, historico_curto: bool = False
) -> None:
    modelo = ModeloVersao(
        id=str(uuid4()),
        nome="ema_10",
        horizonte=7,
        meia_janela=2,
        artefato="teste/model.joblib",
        sha256=uuid4().hex * 2,
        metadados={},
    )
    sessao.add(modelo)
    sessao.flush()
    execucao = ExecucaoPrevisao(
        id=str(uuid4()), modelo_id=modelo.id, data_limite=base, status="sucesso"
    )
    sessao.add_all([execucao, ModeloAtivo(horizonte=7, modelo_id=modelo.id)])
    sessao.flush()
    for dia, previsto in [(base - timedelta(days=5), "9"), (base, "2.5")]:
        sessao.add(
            Previsao(
                item_id=item.id,
                modelo_id=modelo.id,
                data_base=dia,
                preco_base=Decimal("2.3"),
                preco_previsto=Decimal(previsto),
                intervalo_inferior=Decimal("2.4"),
                intervalo_superior=Decimal("9.5"),
                nivel_confianca=Decimal("0.8"),
                historico_curto=historico_curto,
                execucao_id=execucao.id,
            )
        )
    sessao.flush()


@pytest.mark.parametrize(
    ("metodo", "rota"),
    [
        ("get", "/meus-itens"),
        ("post", "/meus-itens"),
        ("put", "/meus-itens/1"),
        ("delete", "/meus-itens/1"),
        ("delete", "/auth/eu"),
    ],
)
def test_sem_login_da_401(cliente: TestClient, metodo: str, rota: str) -> None:
    assert cliente.request(metodo, rota).status_code == 401


def test_compra_em_dolar_faz_as_contas_depois_da_taxa(logado: TestClient, key: Item) -> None:
    posicao = _comprar(logado, key, quantidade=3, valor_pago=1.0, data_compra="2026-10-01")

    assert posicao["item"]["nome"] == key.nome
    assert posicao["valor_pago_usd"] == 1.0
    assert posicao["cotacao"] is None
    assert posicao["data_compra"] == "2026-10-01"
    assert posicao["preco_equilibrio"] == pytest.approx(1.15)
    assert posicao["pago"] == pytest.approx(3)
    assert posicao["valor_agora"] == pytest.approx(6.9)
    assert posicao["liquido"] == pytest.approx(6)
    assert posicao["resultado"] == pytest.approx(3)
    assert posicao["situacao_preco"] == "ok"
    assert posicao["previsao"]["disponivel"] is False


def test_compra_em_real_guarda_o_digitado_e_o_dolar(logado: TestClient, key: Item) -> None:
    posicao = _comprar(logado, key, valor_pago=11.5, moeda="BRL", cotacao=5.75)

    assert (posicao["valor_pago"], posicao["moeda"], posicao["cotacao"]) == (11.5, "BRL", 5.75)
    assert posicao["valor_pago_usd"] == pytest.approx(2)
    assert posicao["pago"] == pytest.approx(2)
    assert posicao["resultado"] == pytest.approx(0)


def test_real_de_centavos_nao_perde_o_valor(logado: TestClient, key: Item) -> None:
    posicao = _comprar(logado, key, quantidade=1000, valor_pago=0.15, moeda="BRL", cotacao=5.7)
    assert posicao["pago"] == pytest.approx(150 / 5.7, abs=0.001)


def test_item_de_centavos_paga_o_minimo_das_duas_taxas(logado: TestClient, sessao: Session) -> None:
    adesivo = _item(sessao, "Adesivo barato", "0.05")
    posicao = _comprar(logado, adesivo, quantidade=1000, valor_pago=0.04)

    # A US$ 0,05 sobram US$ 0,03 (preço / 1,15 diria 0,043 e um lucro que não existe).
    assert posicao["liquido"] == pytest.approx(30)
    assert posicao["resultado"] == pytest.approx(-10)
    assert posicao["preco_equilibrio"] == pytest.approx(0.06)


@pytest.mark.parametrize(
    ("pago", "preco"),
    [
        ("0", "0"),
        ("0.01", "0.03"),
        ("0.04", "0.06"),
        ("0.041", "0.07"),
        ("0.20", "0.23"),
        ("1", "1.15"),
        ("100", "115"),
        ("100000", "115000"),
    ],
)
def test_preco_de_equilibrio(pago: str, preco: str) -> None:
    assert preco_de_equilibrio(Decimal(pago)) == Decimal(preco)


def test_equilibrio_e_o_menor_preco_que_cobre() -> None:
    for centavos in [*range(1, 700), 9_999, 123_457]:
        pago = Decimal(centavos) / 100
        preco = preco_de_equilibrio(pago)
        assert valor_liquido(preco) >= pago > valor_liquido(preco - Decimal("0.01"))


def test_item_que_nao_custou_nada(logado: TestClient, key: Item) -> None:
    posicao = _comprar(logado, key, valor_pago=0)
    assert posicao["preco_equilibrio"] == 0
    assert posicao["resultado"] == pytest.approx(2)


def test_mesmo_item_aceita_varias_compras(logado: TestClient, key: Item) -> None:
    primeira = _comprar(logado, key, valor_pago=1)
    segunda = _comprar(logado, key, valor_pago=2)

    dados = logado.get("/meus-itens").json()
    assert [p["id"] for p in dados["posicoes"]] == [segunda["id"], primeira["id"]]
    assert dados["totais"]["pago"] == pytest.approx(3)
    assert dados["totais"]["valor_agora"] == pytest.approx(4.6)
    assert dados["totais"]["liquido"] == pytest.approx(4)
    assert dados["totais"]["resultado"] == pytest.approx(1)


def test_lista_vazia_tem_totais_zerados(logado: TestClient) -> None:
    dados = logado.get("/meus-itens").json()
    assert dados["posicoes"] == []
    assert dados["totais"]["compras"] == dados["totais"]["pago"] == 0


def test_item_sem_venda_recente_ou_sem_preco_fica_fora_da_soma(
    logado: TestClient, sessao: Session, key: Item
) -> None:
    parado = _item(sessao, "Parado", "50", dia=HOJE - timedelta(days=60))
    _preco(sessao, parado, "50", dia=ONTEM, volume=0, preenchido=True)
    # Saiu da coleta: a última venda é do mesmo dia do último preço, mas faz tempo.
    abandonado = _item(sessao, "Abandonado", "70", dia=HOJE - timedelta(days=31))
    novo = _item(sessao, "Novo", None)
    pouco = _item(sessao, "Vende pouco", "4.60", volume=3)
    _comprar(logado, key, valor_pago=1)
    _comprar(logado, parado, valor_pago=10)
    _comprar(logado, abandonado, valor_pago=20)
    _comprar(logado, novo, valor_pago=5)
    _comprar(logado, pouco, valor_pago=1)

    dados = logado.get("/meus-itens").json()

    assert dados["totais"] == {
        "compras": 5,
        "contadas": 2,
        "sem_venda": 2,
        "sem_preco": 1,
        "pago_fora": 35,
        "vende_pouco": 1,
        "pago": 2,
        "valor_agora": pytest.approx(6.9),
        "liquido": pytest.approx(6),
        "resultado": pytest.approx(4),
    }
    por_nome = {p["item"]["nome"]: p for p in dados["posicoes"]}
    assert por_nome["Parado"]["situacao_preco"] == "sem_venda"
    assert por_nome["Abandonado"]["situacao_preco"] == "sem_venda"
    assert por_nome["Novo"]["situacao_preco"] == "sem_preco"
    assert por_nome["Parado"]["valor_agora"] is None
    assert por_nome["Parado"]["resultado"] is None


def test_venda_ha_exatos_30_dias_ainda_conta(logado: TestClient, sessao: Session) -> None:
    item = _item(sessao, "No limite", "3", dia=HOJE - timedelta(days=30))
    assert _comprar(logado, item)["situacao_preco"] == "ok"


def test_traz_a_ultima_previsao_de_7_dias(logado: TestClient, sessao: Session, key: Item) -> None:
    _prever(sessao, key)
    previsao = _comprar(logado, key)["previsao"]

    assert previsao == {
        "disponivel": True,
        "data_base": ONTEM.isoformat(),
        "data_alvo": (ONTEM + timedelta(days=7)).isoformat(),
        "preco_base": 2.3,
        "preco_previsto": 2.5,
        "intervalo_inferior": 2.4,
        "intervalo_superior": 9.5,
        "incerteza_elevada": False,
        "desatualizada": False,
    }


def test_previsao_velha_ou_com_historico_curto_vem_marcada(
    logado: TestClient, sessao: Session, key: Item
) -> None:
    base = HOJE - timedelta(days=9)
    _preco(sessao, key, "2.30", dia=base, volume=500, preenchido=False)
    _prever(sessao, key, base=base, historico_curto=True)
    previsao = _comprar(logado, key)["previsao"]
    assert previsao["desatualizada"] is True
    assert previsao["incerteza_elevada"] is True


def test_previsao_de_item_parado_nao_vale(logado: TestClient, sessao: Session) -> None:
    parado = _item(sessao, "Parado", "2.30", dia=HOJE - timedelta(days=40))
    _prever(sessao, parado)
    assert _comprar(logado, parado)["previsao"]["disponivel"] is False


def test_lista_sai_de_uma_consulta_so(logado: TestClient, sessao: Session, key: Item) -> None:
    for _ in range(4):
        _comprar(logado, key)
    comandos: list[str] = []

    def anotar(_con, _cur, comando, *_resto) -> None:
        if "FROM posicao" in comando:
            comandos.append(comando)

    conexao = sessao.connection()
    event.listen(conexao, "before_cursor_execute", anotar)
    try:
        assert len(logado.get("/meus-itens").json()["posicoes"]) == 4
    finally:
        event.remove(conexao, "before_cursor_execute", anotar)
    assert len(comandos) == 1


@pytest.mark.parametrize(
    "mudanca",
    [
        {"quantidade": 0},
        {"quantidade": -1},
        {"quantidade": 10_001},
        {"quantidade": 1.5},
        {"valor_pago": -0.01},
        {"valor_pago": 1_000_001},
        {"moeda": "EUR"},
        {"moeda": "BRL"},
        {"moeda": "BRL", "cotacao": 0},
        {"moeda": "BRL", "cotacao": 570},
        {"moeda": "USD", "cotacao": 5.7},
        {"data_compra": (HOJE + timedelta(days=2)).isoformat()},
        {"data_compra": "2003-01-01"},
        {"usuario_id": 1},
        {"item_id": 2_147_483_648},
        {"item_id": 0},
    ],
)
def test_dados_invalidos_dao_422(logado: TestClient, key: Item, mudanca: dict) -> None:
    assert logado.post("/meus-itens", json=_corpo(key, **mudanca)).status_code == 422
    assert logado.get("/meus-itens").json()["posicoes"] == []


def test_item_inexistente_da_404(logado: TestClient) -> None:
    assert logado.post("/meus-itens", json=_corpo(item_id=999_999)).status_code == 404


def test_limite_de_compras_por_conta(
    logado: TestClient, key: Item, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(meus_itens, "LIMITE_POSICOES", 1)
    _comprar(logado, key)
    assert logado.post("/meus-itens", json=_corpo(key)).status_code == 409


def test_conta_apagada_no_meio_do_pedido_da_401(cliente: TestClient, key: Item) -> None:
    fantasma = Usuario(id=2_000_000_000, steam_id=1)
    cliente.app.dependency_overrides[exigir_usuario] = lambda: fantasma
    alerta = {"item_id": key.id, "condicao": "abaixo", "preco_alvo": 1}
    assert cliente.post("/meus-itens", json=_corpo(key)).status_code == 401
    assert cliente.post("/alertas", json=alerta).status_code == 401


@pytest.mark.parametrize("tipo", ["compra", "alerta"])
def test_pedidos_juntos_nao_furam_o_limite(
    conexao: Connection, monkeypatch: pytest.MonkeyPatch, tipo: str
) -> None:
    """Com conexões e commits de verdade: dentro da transação do teste não haveria disputa."""
    monkeypatch.setattr(meus_itens, "LIMITE_POSICOES", 1)
    monkeypatch.setattr(alertas, "LIMITE_ALERTAS", 1)
    engine = conexao.engine
    with Session(engine) as s:
        usuario, item = Usuario(steam_id=1), Item(appid=440, market_hash_name="x", nome="x")
        s.add_all([usuario, item])
        s.commit()
        usuario_id, item_id = usuario.id, item.id
    largada = Barrier(4)

    def tentar(_: int) -> bool:
        with Session(engine) as s:
            s.connection()
            largada.wait(timeout=10)
            try:
                if tipo == "compra":
                    dados = {"quantidade": 1, "valor_pago": 1, "moeda": "USD", "valor_pago_usd": 1}
                    meus_itens.criar(s, Posicao(usuario_id=usuario_id, item_id=item_id, **dados))
                else:
                    alertas.criar(s, usuario_id, item_id, None, CondicaoAlerta.ABAIXO, Decimal(1))
            except (meus_itens.LimiteDePosicoesError, alertas.LimiteDeAlertasError):
                return False
            return True

    try:
        with ThreadPoolExecutor(4) as fila:
            assert sorted(fila.map(tentar, range(4))) == [False, False, False, True]
    finally:
        with Session(engine) as s:
            s.execute(delete(Usuario).where(Usuario.id == usuario_id))
            s.execute(delete(Item).where(Item.id == item_id))
            s.commit()


@pytest.mark.parametrize("posicao_id", [0, 2_147_483_648, 10**30])
def test_id_que_nao_cabe_no_banco_da_422(logado: TestClient, posicao_id: int) -> None:
    assert logado.put(f"/meus-itens/{posicao_id}", json=_corpo()).status_code == 422
    assert logado.delete(f"/meus-itens/{posicao_id}").status_code == 422


def test_editar_troca_moeda_e_refaz_o_dolar(logado: TestClient, key: Item) -> None:
    posicao = _comprar(logado, key, valor_pago=11.5, moeda="BRL", cotacao=5.75)

    resposta = logado.put(f"/meus-itens/{posicao['id']}", json=_corpo(quantidade=2, valor_pago=1.5))

    assert resposta.status_code == 200
    editada = resposta.json()
    assert (editada["quantidade"], editada["moeda"], editada["cotacao"]) == (2, "USD", None)
    assert editada["pago"] == pytest.approx(3)
    assert editada["item"]["id"] == key.id


def test_remover(logado: TestClient, key: Item) -> None:
    posicao = _comprar(logado, key)
    assert logado.delete(f"/meus-itens/{posicao['id']}").status_code == 204
    assert logado.get("/meus-itens").json()["posicoes"] == []
    assert logado.delete(f"/meus-itens/{posicao['id']}").status_code == 204


def test_compra_de_outra_pessoa_e_como_se_nao_existisse(
    logado: TestClient, sessao: Session, key: Item
) -> None:
    minha = _comprar(logado, key, valor_pago=1)
    _entrar(logado, sessao, OUTRA)

    assert logado.get("/meus-itens").json()["posicoes"] == []
    alheia = logado.put(f"/meus-itens/{minha['id']}", json=_corpo(valor_pago=9))
    inexistente = logado.put("/meus-itens/999999", json=_corpo(valor_pago=9))
    assert (alheia.status_code, alheia.json()) == (inexistente.status_code, inexistente.json())
    assert alheia.status_code == 404
    assert logado.delete(f"/meus-itens/{minha['id']}").status_code == 204

    _entrar(logado, sessao, EU)
    [intacta] = logado.get("/meus-itens").json()["posicoes"]
    assert intacta["valor_pago"] == 1


def _linhas_do_usuario(sessao: Session, usuario_id: int) -> dict[str, int]:
    """Linhas em toda tabela que aponta para usuario: tabela nova entra na conta sozinha."""
    contagem = {}
    for tabela in Base.metadata.sorted_tables:
        for chave in tabela.foreign_keys:
            if chave.column.table.name == "usuario":
                contagem[tabela.name] = sessao.scalar(
                    select(func.count()).select_from(tabela).where(chave.parent == usuario_id)
                )
    return contagem


def _encher_conta(sessao: Session, steam_id: int, item: Item) -> int:
    usuario = _usuario(sessao, steam_id)
    sessao.add_all(
        [
            ItemAcompanhado(usuario_id=usuario.id, item_id=item.id, preco_inclusao=1),
            Alerta(
                usuario_id=usuario.id,
                item_id=item.id,
                condicao=CondicaoAlerta.ABAIXO,
                preco_alvo=1,
            ),
            Posicao(
                usuario_id=usuario.id,
                item_id=item.id,
                quantidade=1,
                valor_pago=1,
                moeda="USD",
                valor_pago_usd=1,
            ),
        ]
    )
    sessao.flush()
    return usuario.id


def test_apagar_conta_leva_tudo_dela_e_so_dela(
    cliente: TestClient, sessao: Session, key: Item
) -> None:
    outra_sessao = sessoes.entrar(sessao, EU, None, dias=1)
    _entrar(cliente, sessao, OUTRA)
    _entrar(cliente, sessao, EU)
    eu, outra = _encher_conta(sessao, EU, key), _encher_conta(sessao, OUTRA, key)
    antes = _linhas_do_usuario(sessao, outra)
    assert set(antes) == {"sessao_login", "item_acompanhado", "alerta", "posicao"}
    assert all(antes.values())
    assert all(_linhas_do_usuario(sessao, eu).values())

    resposta = cliente.delete("/auth/eu")

    assert resposta.status_code == 204
    assert f'{COOKIE_SESSAO}=""' in resposta.headers["set-cookie"]
    sessao.expire_all()
    assert not any(_linhas_do_usuario(sessao, eu).values())
    assert sessao.scalar(select(func.count()).where(Usuario.id == eu)) == 0
    assert _linhas_do_usuario(sessao, outra) == antes
    assert sessao.get(Usuario, outra) is not None
    # O catálogo não é de ninguém, e a sessão aberta em outro aparelho também caiu.
    assert sessao.get(Item, key.id) is not None
    cliente.cookies.set(COOKIE_SESSAO, outra_sessao)
    assert cliente.get("/auth/eu").status_code == 401


def test_entrar_de_novo_depois_de_apagar_comeca_do_zero(
    logado: TestClient, sessao: Session, key: Item
) -> None:
    _comprar(logado, key)
    logado.delete("/auth/eu")
    _entrar(logado, sessao, EU)
    assert logado.get("/meus-itens").json()["posicoes"] == []
    assert sessao.scalar(select(func.count()).select_from(SessaoLogin)) == 1


def test_modelo_e_migracao_combinam(sessao: Session) -> None:
    colunas = set(
        sessao.scalars(
            text("select column_name from information_schema.columns where table_name = 'posicao'")
        )
    )
    assert colunas == set(Posicao.__table__.columns.keys())
