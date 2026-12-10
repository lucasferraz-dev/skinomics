import json
import random
import time
from contextlib import nullcontext
from datetime import date, timedelta
from decimal import Decimal

import httpx2 as httpx
import pytest
from fastapi.testclient import TestClient
from nacl.signing import SigningKey
from sqlalchemy.orm import Session

from app.api import discord as rota
from app.core.config import get_settings
from app.discord import cliente
from app.discord.assinatura import assinatura_valida
from app.discord.mensagens import mensagem_preco
from app.main import create_app
from app.models import Item, PrecoDiario
from app.schemas.item import ItemResumo
from app.schemas.previsao import PrevisaoItem
from app.servicos.decisao import decidir

CHAVE = SigningKey.generate()
PUBLICA = CHAVE.verify_key.encode().hex()
HOJE = date(2026, 12, 1)


def _assinado(corpo: dict) -> tuple[bytes, dict[str, str]]:
    bruto = json.dumps(corpo).encode()
    carimbo = "1764600000"
    assinatura = CHAVE.sign(carimbo.encode() + bruto).signature.hex()
    return bruto, {"X-Signature-Ed25519": assinatura, "X-Signature-Timestamp": carimbo}


# --- decisão (igual à do site) ---

HISTORICO = [10 + i * 0.05 for i in range(90)]  # o preço 10 é o mais barato do período


def _decidir(previsto, inferior, superior, *, hoje=10.0, base=10.0, volume=500, cobertura=None):
    return decidir(
        hoje,
        HISTORICO,
        preco_base=base,
        preco_previsto=previsto,
        inferior=inferior,
        superior=superior,
        cobertura_teste=cobertura,
        volume_7d=volume,
    )


def test_decisao_comprar_quando_barato_e_com_alta():
    d = _decidir(10.5, 9.8, 11.2)
    assert d.veredito == "comprar"
    assert d.mais_barato_que > 0.95


def test_decisao_faixa_simetrica_da_metade_de_chance():
    d = _decidir(10, 9, 100 / 9)
    assert abs(d.chance_subir - 0.5) < 1e-9
    assert d.chance_lucro < d.chance_subir


def test_decisao_cobertura_menor_deixa_chances_menos_extremas():
    assert (
        _decidir(10.5, 9.8, 11.2, cobertura=0.7).chance_subir
        < _decidir(10.5, 9.8, 11.2).chance_subir
    )


def test_decisao_sem_leitura_nos_mesmos_casos_do_site():
    assert _decidir(11, 10, 12, volume=5).motivo == "pouco_volume"
    assert _decidir(0.03, 0.03, 0.04, hoje=0.03, base=0.03).motivo == "piso"
    assert _decidir(None, None, None).motivo == "sem_previsao"
    assert (
        decidir(
            10, HISTORICO[:5], preco_base=None, preco_previsto=None, inferior=None, superior=None
        ).motivo
        == "pouco_historico"
    )


# --- assinatura ---


def test_assinatura_confere_e_recusa_corpo_trocado():
    bruto, cabecalhos = _assinado({"type": 1})
    args = (PUBLICA, cabecalhos["X-Signature-Ed25519"], cabecalhos["X-Signature-Timestamp"])
    assert assinatura_valida(*args, bruto)
    assert not assinatura_valida(*args, bruto + b" ")
    assert not assinatura_valida(PUBLICA, "nao-e-hex", "1", bruto)


# --- mensagens ---


def _resumo(**extra) -> ItemResumo:
    dados = dict(
        id=7,
        appid=730,
        market_hash_name="AK-47 | Redline (Field-Tested)",
        nome="AK-47 | Redline (Field-Tested)",
        tipo=None,
        icon_url="https://cdn/icone",
        preco_atual=10.0,
        data_preco=HOJE,
        variacao_7d=-0.05,
        volume_7d=500,
    )
    return ItemResumo(**(dados | extra))


def _previsao(**extra) -> PrevisaoItem:
    dados = dict(
        item_id=7,
        horizonte=7,
        disponivel=True,
        preco_base=10.0,
        preco_previsto=10.5,
        intervalo_inferior=9.8,
        intervalo_superior=11.2,
        nivel_confianca=0.8,
    )
    return PrevisaoItem(**(dados | extra))


def test_mensagem_preco_em_portugues_com_real_e_veredito():
    msg = mensagem_preco(
        _resumo(),
        _previsao(),
        HISTORICO,
        locale="pt-BR",
        site_url="https://site",
        cambio=5.5,
        sorteio=random.Random(1),
    )
    embed = msg["embeds"][0]
    assert embed["url"] == "https://site/itens/7"
    assert "Bom momento para comprar" in embed["description"]
    preco = next(c["value"] for c in embed["fields"] if c["name"] == "Preço")
    assert "US$ 10,00" in preco and "R$ 55,00" in preco
    assert any(c["name"] == "Chance de lucro revendendo" for c in embed["fields"])


def test_mensagem_preco_em_ingles_sem_real():
    msg = mensagem_preco(
        _resumo(), _previsao(), HISTORICO, locale="en-US", site_url="https://site", cambio=5.5
    )
    embed = msg["embeds"][0]
    assert "Good time to buy" in embed["description"]
    assert not any("R$" in c["value"] for c in embed["fields"])


def test_mensagem_preco_sem_previsao_explica_o_motivo():
    msg = mensagem_preco(
        _resumo(),
        PrevisaoItem(item_id=7, horizonte=7, disponivel=False),
        HISTORICO,
        locale="pt-BR",
        site_url="https://site",
    )
    assert "Sem resposta segura" in msg["embeds"][0]["description"]


# --- rota ---


@pytest.fixture
def bot(sessao: Session, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("SKINOMICS_DISCORD_PUBLIC_KEY", PUBLICA)
    get_settings.cache_clear()
    enviados: list[tuple[str, str, dict]] = []
    monkeypatch.setattr(
        cliente, "completar_resposta", lambda app, token, msg: enviados.append((app, token, msg))
    )
    monkeypatch.setattr(cliente, "cotacao_dolar", lambda: 5.0)
    app = create_app()
    app.dependency_overrides[rota.obter_fabrica_sessao] = lambda: lambda: nullcontext(sessao)
    with TestClient(app) as c:
        yield c, enviados
    get_settings.cache_clear()


@pytest.fixture
def redline(sessao: Session) -> Item:
    item = Item(
        appid=730,
        market_hash_name="AK-47 | Redline (Field-Tested)",
        nome="AK-47 | Redline (Field-Tested)",
    )
    sessao.add(item)
    sessao.flush()
    sessao.add_all(
        PrecoDiario(
            item_id=item.id,
            data=HOJE - timedelta(days=d),
            preco=Decimal("10") + Decimal(d) / 20,
            volume=20,
            preenchido=False,
        )
        for d in range(60)
    )
    sessao.flush()
    return item


def _postar(c: TestClient, corpo: dict):
    bruto, cabecalhos = _assinado(corpo)
    return c.post("/discord/interactions", content=bruto, headers=cabecalhos)


def test_rota_recusa_sem_assinatura_valida(bot):
    c, _ = bot
    resposta = c.post(
        "/discord/interactions",
        json={"type": 1},
        headers={"X-Signature-Ed25519": "00", "X-Signature-Timestamp": "1"},
    )
    assert resposta.status_code == 401


def test_rota_responde_ping(bot):
    c, _ = bot
    assert _postar(c, {"type": 1}).json() == {"type": 1}


def test_rota_ajuda_responde_na_hora_e_so_para_quem_pediu(bot):
    c, _ = bot
    corpo = _postar(c, {"type": 2, "locale": "pt-BR", "data": {"name": "help"}}).json()
    assert corpo["type"] == 4
    assert corpo["data"]["flags"] == 64
    assert "/preco" in corpo["data"]["content"]


def test_rota_autocompleta_pelo_nome(bot, redline):
    c, _ = bot
    corpo = _postar(
        c,
        {
            "type": 4,
            "data": {
                "name": "price",
                "options": [{"name": "item", "value": "redl", "focused": True}],
            },
        },
    ).json()
    assert corpo["type"] == 8
    assert {"name": redline.nome, "value": str(redline.id)} in corpo["data"]["choices"]


def test_sugestoes_poem_skins_antes_das_caixas_mesmo_com_menos_volume(sessao, redline):
    caixa = Item(appid=730, market_hash_name="Revolution Case", nome="Revolution Case")
    sessao.add(caixa)
    sessao.flush()
    sessao.add(
        PrecoDiario(item_id=caixa.id, data=HOJE, preco=Decimal("1"), volume=90000, preenchido=False)
    )
    sessao.flush()
    nomes = [s["name"] for s in rota.sugestoes(sessao, "")]
    assert nomes.index(redline.nome) < nomes.index(caixa.nome)
    # Quem procura a caixa pelo nome continua achando.
    assert [s["name"] for s in rota.sugestoes(sessao, "revolution")] == [caixa.nome]


def test_rota_preco_responde_direto_quando_fica_pronta_a_tempo(bot, redline):
    c, enviados = bot
    corpo = {
        "type": 2,
        "locale": "pt-BR",
        "application_id": "app",
        "token": "tk",
        "data": {"name": "price", "options": [{"name": "item", "value": str(redline.id)}]},
    }
    resposta = _postar(c, corpo).json()
    assert resposta["type"] == 4
    embed = resposta["data"]["embeds"][0]
    assert embed["title"] == redline.nome
    assert "R$ 50,00" in embed["fields"][0]["value"]
    assert enviados == []


def test_rota_preco_demorada_adia_e_completa_a_mensagem(bot, redline, monkeypatch):
    c, enviados = bot
    montar = rota.montar_resposta

    def devagar(fabrica, dados):
        time.sleep(0.2)
        return montar(fabrica, dados)

    monkeypatch.setattr(rota, "montar_resposta", devagar)
    monkeypatch.setattr(rota, "PRAZO_RESPOSTA_DIRETA", 0.01)
    corpo = {
        "type": 2,
        "locale": "pt-BR",
        "application_id": "app",
        "token": "tk",
        "data": {"name": "price", "options": [{"name": "item", "value": str(redline.id)}]},
    }
    assert _postar(c, corpo).json() == {"type": 5}
    app_id, token, msg = enviados[-1]
    assert (app_id, token) == ("app", "tk")
    assert msg["embeds"][0]["title"] == redline.nome


def test_rota_preco_aceita_nome_digitado_sem_escolher_sugestao(bot, redline):
    c, _ = bot
    corpo = {
        "type": 2,
        "locale": "en-US",
        "application_id": "app",
        "token": "tk",
        "data": {"name": "price", "options": [{"name": "item", "value": "AK-47 | Redline"}]},
    }
    assert _postar(c, corpo).json()["data"]["embeds"][0]["title"] == redline.nome


def test_rota_preco_item_inexistente_avisa_so_quem_pediu(bot):
    c, _ = bot
    corpo = {
        "type": 2,
        "locale": "pt-BR",
        "application_id": "app",
        "token": "tk",
        "data": {"name": "price", "options": [{"name": "item", "value": "nada disso"}]},
    }
    assert "Não achei" in _postar(c, corpo).json()["data"]["content"]


# --- completar a resposta adiada ---


def _patch_com(respostas: list, chamadas: list):
    def patch(url, json, timeout, headers):
        assert headers["User-Agent"].startswith("DiscordBot (")
        chamadas.append(url)
        r = respostas.pop(0)
        if isinstance(r, Exception):
            raise r
        return r

    return patch


def test_completar_tenta_de_novo_no_429_esperando_o_que_o_discord_pede(monkeypatch):
    pedido = httpx.Request("PATCH", "https://discord.com")
    respostas = [
        httpx.Response(429, headers={"Retry-After": "0.5"}, request=pedido),
        httpx.Response(200, request=pedido),
    ]
    chamadas, esperas = [], []
    monkeypatch.setattr(cliente.httpx, "patch", _patch_com(respostas, chamadas))

    cliente.completar_resposta("app", "tk", {"content": "oi"}, esperar=esperas.append)

    assert len(chamadas) == 2
    assert esperas == [0.5]


def test_completar_desiste_logo_quando_o_discord_recusa_a_mensagem(monkeypatch):
    pedido = httpx.Request("PATCH", "https://discord.com")
    respostas = [httpx.Response(400, text="Invalid Form Body", request=pedido)]
    chamadas, esperas = [], []
    monkeypatch.setattr(cliente.httpx, "patch", _patch_com(respostas, chamadas))
    novas = []
    monkeypatch.setattr(
        cliente.httpx,
        "post",
        lambda url, json, timeout, headers: (
            novas.append((url, json)) or httpx.Response(200, request=pedido)
        ),
    )

    cliente.completar_resposta("app", "tk", {"content": "oi"}, esperar=esperas.append)

    assert len(chamadas) == 1
    assert esperas == []
    # Sem conseguir editar o "pensando…", a resposta vai como mensagem nova.
    assert novas == [("https://discord.com/api/v10/webhooks/app/tk", {"content": "oi"})]


def test_cotacao_vencida_sai_na_hora_e_atualiza_em_segundo_plano(monkeypatch):
    buscas = []
    monkeypatch.setattr(cliente, "_buscar_cotacao", lambda timeout: buscas.append(timeout))
    monkeypatch.setattr(cliente, "_cambio", (5.0, time.monotonic() - 2 * cliente.UMA_HORA))

    assert cliente.cotacao_dolar() == 5.0
    for _ in range(50):
        if buscas:
            break
        time.sleep(0.01)
    assert buscas == [5]


def test_cotacao_guardada_ha_pouco_nao_busca_de_novo(monkeypatch):
    buscas = []
    monkeypatch.setattr(cliente, "_buscar_cotacao", lambda timeout: buscas.append(timeout))
    monkeypatch.setattr(cliente, "_cambio", (5.0, time.monotonic()))

    assert cliente.cotacao_dolar() == 5.0
    assert buscas == []
