from collections.abc import Callable
from contextlib import nullcontext
from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path

import httpx2 as httpx
import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.coleta.espera import arquivos, ler
from app.coleta.gravacao import (
    ItemCatalogo,
    PrecoDia,
    gravar_itens,
    gravar_precos,
    substituir_series,
)
from app.coleta.historico_steam import (
    ativar_itens,
    coletar,
    itens_pendentes,
    ler_lista,
    serie_diaria,
)
from app.coleta.steam import (
    CS2,
    TF2,
    LimiteDaSteamError,
    LoginSteamError,
    MercadoSteam,
    MoedaInesperadaError,
    PontoHistorico,
)
from app.models import ExecucaoColeta, Item, PrecoDiario, StatusExecucao

KEY = "Mann Co. Supply Crate Key"
CAIXA = "Winter 2025 Cosmetic Case"
AGORA = datetime(2026, 11, 3, 17, 0, tzinfo=UTC)


def _ponto(momento: str, preco: str, volume: int) -> PontoHistorico:
    return PontoHistorico(
        datetime.fromisoformat(momento).replace(tzinfo=UTC), Decimal(preco), volume
    )


def _resposta(precos: list, prefixo: str = "R$") -> httpx.Response:
    corpo = {"success": True, "price_prefix": prefixo, "price_suffix": "", "prices": precos}
    return httpx.Response(200, json=corpo)


def _mercado(responder: Callable[[httpx.Request], httpx.Response], esperas: list | None = None):
    cliente = httpx.Client(transport=httpx.MockTransport(responder))
    return MercadoSteam(
        cliente, intervalo=20, esperar=(esperas if esperas is not None else []).append
    )


# --- lista de itens -----------------------------------------------------------------------


def test_lista_ignora_comentarios_e_linhas_vazias_mas_nao_o_jogo_da_velha_do_nome(
    tmp_path: Path,
) -> None:
    arquivo = tmp_path / "itens.txt"
    arquivo.write_text(
        "# Caixas\n"
        "\n"
        "  Winter 2025 Cosmetic Case  \n"
        "Mann Co. Supply Munition Series #91\n"
        "Vintage Tyrant's Helm # liquidez boa\n",
        encoding="utf-8",
    )

    assert ler_lista(arquivo) == [
        "Winter 2025 Cosmetic Case",
        "Mann Co. Supply Munition Series #91",
        "Vintage Tyrant's Helm",
    ]


@pytest.mark.parametrize("arquivo", ["itens_tf2.txt", "itens_cs2.txt"])
def test_lista_versionada_nao_tem_nome_repetido(arquivo: str) -> None:
    nomes = ler_lista(Path(__file__).parents[1] / "app" / "coleta" / arquivo)

    assert nomes
    assert len(nomes) == len(set(nomes))


# --- série diária -------------------------------------------------------------------------


def test_dia_e_a_media_ponderada_pelo_volume_e_a_soma_das_vendas() -> None:
    pontos = [_ponto("2026-11-01T10:00", "2.00", 30), _ponto("2026-11-01T11:00", "3.00", 10)]

    (dia,) = serie_diaria(1, pontos, datetime(2026, 11, 2, 1, tzinfo=UTC))

    assert (dia.data, dia.preco, dia.volume, dia.preenchido) == (
        date(2026, 11, 1),
        Decimal("2.2500"),
        40,
        False,
    )


def test_dia_sem_venda_repete_o_ultimo_preco_ate_ontem_e_hoje_fica_de_fora() -> None:
    pontos = [
        _ponto("2026-10-30T01:00", "1.50", 5),
        _ponto("2026-11-01T01:00", "1.70", 8),
        _ponto("2026-11-03T09:00", "9.99", 1),  # hoje: parcial
    ]

    serie = serie_diaria(1, pontos, AGORA)

    assert [(d.data.day, d.preco, d.volume, d.preenchido) for d in serie] == [
        (30, Decimal("1.5000"), 5, False),
        (31, Decimal("1.5000"), 0, True),
        (1, Decimal("1.7000"), 8, False),
        (2, Decimal("1.7000"), 0, True),
    ]
    assert all(d.coletado_em == AGORA for d in serie)


def test_item_que_so_vendeu_hoje_nao_tem_serie() -> None:
    assert serie_diaria(1, [_ponto("2026-11-03T09:00", "1.00", 1)], AGORA) == []


# --- cliente da Steam ---------------------------------------------------------------------


def test_le_o_historico_e_espera_entre_as_requisicoes() -> None:
    pedidos: list[httpx.Request] = []
    esperas: list[float] = []

    def steam(pedido: httpx.Request) -> httpx.Response:
        pedidos.append(pedido)
        return _resposta([["Nov 02 2026 16: +0", 2.159, "1644"]])

    mercado = _mercado(steam, esperas)
    mercado.historico(440, KEY)
    (ponto,) = mercado.historico(440, CAIXA)

    assert ponto == PontoHistorico(datetime(2026, 11, 2, 16, tzinfo=UTC), Decimal("2.159"), 1644)
    assert pedidos[0].url.params["market_hash_name"] == KEY
    assert esperas == [20]  # só entre a primeira e a segunda


def test_variacao_sorteia_segundos_a_mais_em_cada_espera() -> None:
    esperas: list[float] = []
    sorteios = iter([0.5, 0.0])
    cliente = httpx.Client(transport=httpx.MockTransport(lambda _: _resposta([])))
    mercado = MercadoSteam(
        cliente, intervalo=30, variacao=10, esperar=esperas.append, sortear=lambda: next(sorteios)
    )

    for _ in range(3):
        mercado.historico(440, KEY)

    assert esperas == [35, 30]


@pytest.mark.parametrize(
    ("resposta", "erro"),
    [
        (httpx.Response(429), LimiteDaSteamError),
        (httpx.Response(400, text="[]"), LoginSteamError),
        (_resposta([], prefixo="$"), MoedaInesperadaError),
    ],
)
def test_recusas_que_valem_para_a_coleta_toda(resposta: httpx.Response, erro: type) -> None:
    with pytest.raises(erro):
        _mercado(lambda _: resposta).historico(440, KEY)


def test_aceita_a_moeda_pedida() -> None:
    cliente = httpx.Client(transport=httpx.MockTransport(lambda _: _resposta([], prefixo="$")))

    assert MercadoSteam(cliente, moeda="USD", esperar=lambda _: None).historico(440, KEY) == []


# --- regravação no banco ------------------------------------------------------------------


def _catalogo(sessao: Session) -> dict[str, int]:
    ids = gravar_itens(sessao, [ItemCatalogo(440, nome, nome) for nome in (KEY, CAIXA)])
    return {nome: id_ for (_, nome), id_ in ids.items()}


def _serie(sessao: Session, item_id: int) -> dict[date, Decimal]:
    consulta = select(PrecoDiario).where(PrecoDiario.item_id == item_id)
    return {p.data: p.preco for p in sessao.scalars(consulta)}


def _ultima_execucao(sessao: Session) -> ExecucaoColeta:
    return sessao.scalars(select(ExecucaoColeta).order_by(ExecucaoColeta.id.desc())).first()


def test_pendentes_sao_os_itens_cuja_serie_nao_chega_a_ontem(sessao: Session) -> None:
    ids = _catalogo(sessao)
    ontem = date(2026, 11, 2)
    gravar_precos(sessao, [PrecoDia(ids[KEY], ontem, Decimal("2.2"), 5, False, AGORA)])
    gravar_precos(
        sessao, [PrecoDia(ids[CAIXA], date(2026, 10, 30), Decimal("0.03"), 5, False, AGORA)]
    )

    assert itens_pendentes(sessao, ontem) == [CAIXA]
    # Com uma lista, um nome fora do catálogo também é pendente (a coleta o cria).
    assert itens_pendentes(sessao, ontem, [KEY, "Item Novo"]) == ["Item Novo"]
    assert itens_pendentes(sessao, date(2026, 10, 30)) == []


def test_cada_jogo_coleta_so_os_seus_itens(sessao: Session, tmp_path: Path) -> None:
    ids = _catalogo(sessao)
    pedidos: list[str] = []

    def responder(pedido: httpx.Request) -> httpx.Response:
        if "pricehistory" not in pedido.url.path:
            return httpx.Response(404)  # a busca do ícone, que não interessa aqui
        pedidos.append(pedido.url.params["appid"])
        return _resposta([["Nov 01 2026 01: +0", 2.2, "50"]])

    flashback = "M4A1-S | Flashback (Minimal Wear)"
    ontem = date(2026, 11, 2)
    assert itens_pendentes(sessao, ontem, appid=CS2) == []
    assert itens_pendentes(sessao, ontem, [flashback], appid=CS2) == [flashback]

    resumo = coletar(
        lambda: nullcontext(sessao), _mercado(responder), tmp_path, AGORA, [flashback], appid=CS2
    )

    assert (resumo.itens_ok, resumo.falhas) == (1, {})
    assert pedidos == ["730"]
    novo = sessao.scalars(select(Item).where(Item.market_hash_name == flashback)).one()
    assert novo.appid == CS2
    # Os itens de TF2 ficaram de fora.
    assert not _serie(sessao, ids[KEY])
    assert itens_pendentes(sessao, ontem, appid=CS2) == []


def test_imagem_do_cs2_sai_do_csgo_api_e_so_a_que_falta_vai_a_steam(
    sessao: Session, tmp_path: Path
) -> None:
    faca, luva = "★ Karambit | Night (Field-Tested)", "★ Sport Gloves | Occult (Battle-Scarred)"
    paginas: list[str] = []

    def steam(pedido: httpx.Request) -> httpx.Response:
        if pedido.url.path.startswith("/market/listings/"):
            paginas.append(str(pedido.url))
            return httpx.Response(200, text='<script>{\\"icon_url\\":\\"da-steam\\"}</script>')
        return _resposta([["Nov 01 2026 01: +0", 150.0, "3"]])

    coletar(
        lambda: nullcontext(sessao),
        _mercado(steam),
        tmp_path,
        AGORA,
        [faca, luva],
        appid=CS2,
        imagens_cs2=lambda: {faca: "https://img/faca"},
        cores_cs2=lambda: {faca: "#eb4b4b"},
    )

    icones = dict(sessao.execute(select(Item.market_hash_name, Item.icon_url)).all())
    assert icones[faca] == "https://img/faca"
    assert icones[luva] == "https://community.cloudflare.steamstatic.com/economy/image/da-steam"
    assert len(paginas) == 1 and "Sport%20Gloves" in paginas[0]
    cores = dict(sessao.execute(select(Item.market_hash_name, Item.raridade)).all())
    assert cores[faca] == "#eb4b4b"
    assert cores[luva] is None


def test_csgo_api_fora_do_ar_cai_na_steam(sessao: Session, tmp_path: Path) -> None:
    faca = "★ Karambit | Night (Field-Tested)"

    def steam(pedido: httpx.Request) -> httpx.Response:
        if pedido.url.path.startswith("/market/listings/"):
            return httpx.Response(200, text='<script>{\\"icon_url\\":\\"da-steam\\"}</script>')
        return _resposta([["Nov 01 2026 01: +0", 150.0, "3"]])

    def fora_do_ar() -> dict[str, str]:
        raise httpx.ConnectError("sem rede")

    coletar(
        lambda: nullcontext(sessao),
        _mercado(steam),
        tmp_path,
        AGORA,
        [faca],
        appid=CS2,
        imagens_cs2=fora_do_ar,
    )

    item = sessao.scalars(select(Item).where(Item.market_hash_name == faca)).one()
    assert item.icon_url.endswith("/da-steam")


def test_treino_cria_itens_inativos_e_nao_busca_imagem(sessao: Session, tmp_path: Path) -> None:
    _catalogo(sessao)
    caminhos: list[str] = []

    def responder(pedido: httpx.Request) -> httpx.Response:
        caminhos.append(pedido.url.path)
        return _resposta([["Nov 01 2026 01: +0", 2.2, "50"]])

    nome = "AK-47 | Redline (Field-Tested)"
    resumo = coletar(
        lambda: nullcontext(sessao),
        _mercado(responder),
        tmp_path,
        AGORA,
        [nome],
        appid=CS2,
        treino=True,
    )

    assert resumo.itens_ok == 1
    novo = sessao.scalars(select(Item).where(Item.market_hash_name == nome)).one()
    assert novo.ativo is False
    assert novo.icon_url is None
    # Só o histórico: nenhuma visita à página de anúncios, que é a que mais leva 429.
    assert all("pricehistory" in caminho for caminho in caminhos)


def test_item_de_treino_que_entra_na_lista_do_site_volta_a_ficar_ativo(sessao: Session) -> None:
    redline, vulcan = "AK-47 | Redline (Field-Tested)", "AK-47 | Vulcan (Field-Tested)"
    gravar_itens(sessao, [ItemCatalogo(CS2, n, n, ativo=False) for n in (redline, vulcan)])

    assert ativar_itens(sessao, [redline, "Fora do catálogo"], CS2) == 1
    assert ativar_itens(sessao, [redline], CS2) == 0  # já estava ativo
    assert ativar_itens(sessao, [vulcan], TF2) == 0  # outro jogo, outro item

    ativos = {i.market_hash_name: i.ativo for i in sessao.scalars(select(Item))}
    assert ativos[redline] is True
    assert ativos[vulcan] is False


def test_troca_a_serie_inteira_do_item(sessao: Session, tmp_path: Path) -> None:
    ids = _catalogo(sessao)
    # Série antiga (em reais, mais longa): nenhum dia dela pode sobrar.
    antigos = [date(2026, 10, 30), date(2026, 10, 31)]
    gravar_precos(
        sessao, [PrecoDia(ids[KEY], d, Decimal("11.00"), 9, False, AGORA) for d in antigos]
    )

    resumo = coletar(
        lambda: nullcontext(sessao),
        _mercado(lambda _: _resposta([["Nov 01 2026 01: +0", 2.2, "50"]])),
        tmp_path,
        AGORA,
    )

    assert (resumo.itens_ok, resumo.precos, resumo.falhas) == (2, 4, {})
    assert _serie(sessao, ids[KEY]) == {
        date(2026, 11, 1): Decimal("2.2000"),
        date(2026, 11, 2): Decimal("2.2000"),
    }
    assert _ultima_execucao(sessao).status is StatusExecucao.SUCESSO


def test_no_429_grava_o_que_ja_baixou_e_para(sessao: Session, tmp_path: Path) -> None:
    ids = _catalogo(sessao)
    respostas = iter([_resposta([["Nov 01 2026 01: +0", 2.2, "50"]]), httpx.Response(429)])

    resumo = coletar(
        lambda: nullcontext(sessao), _mercado(lambda _: next(respostas)), tmp_path, AGORA
    )

    assert resumo.itens_ok == 1
    assert resumo.falhas == {CAIXA: "não coletado"}
    assert _serie(sessao, ids[KEY])
    execucao = _ultima_execucao(sessao)
    assert execucao.status is StatusExecucao.PARCIAL
    assert "429" in execucao.erro
    assert execucao.itens_falha == 1
    assert [(f.appid, f.market_hash_name, f.motivo) for f in execucao.falhas] == [
        (440, CAIXA, "não coletado")
    ]


def test_processo_que_morre_no_meio_nao_perde_os_itens_ja_baixados(
    sessao: Session, tmp_path: Path
) -> None:
    ids = _catalogo(sessao)
    pedidos: list[str] = []

    def morre_na_caixa(requisicao: httpx.Request) -> httpx.Response:
        if CAIXA.split()[0] in str(requisicao.url):
            raise RuntimeError("o PC dormiu")
        return _resposta([["Nov 01 2026 01: +0", 2.2, "50"]])

    def anota(requisicao: httpx.Request) -> httpx.Response:
        pedidos.append(requisicao.url.params["market_hash_name"])
        return _resposta([["Nov 01 2026 01: +0", 0.5, "9"]])

    with pytest.raises(RuntimeError):
        coletar(lambda: nullcontext(sessao), _mercado(morre_na_caixa), tmp_path, AGORA)
    assert not _serie(sessao, ids[KEY])

    resumo = coletar(lambda: nullcontext(sessao), _mercado(anota), tmp_path, AGORA, pendentes=True)

    # O item que ficou no PC entrou no banco e não custou outro pedido à Steam.
    assert pedidos == [CAIXA]
    assert _serie(sessao, ids[KEY])[date(2026, 11, 1)] == Decimal("2.2000")
    assert _serie(sessao, ids[CAIXA])
    assert (resumo.itens_ok, resumo.baixados) == (2, 1)
    assert not arquivos(tmp_path, TF2)


def test_sem_nenhum_item_coletado_a_execucao_e_falha(sessao: Session, tmp_path: Path) -> None:
    ids = _catalogo(sessao)
    gravar_precos(
        sessao, [PrecoDia(ids[KEY], date(2026, 10, 30), Decimal("11.00"), 9, False, AGORA)]
    )
    sessao.commit()

    with pytest.raises(LoginSteamError):
        coletar(
            lambda: nullcontext(sessao),
            _mercado(lambda _: httpx.Response(400, text="[]")),
            tmp_path,
            AGORA,
        )

    assert _ultima_execucao(sessao).status is StatusExecucao.FALHA
    assert _serie(sessao, ids[KEY]) == {date(2026, 10, 30): Decimal("11.0000")}


def test_somente_os_itens_pedidos_e_cria_os_novos(sessao: Session, tmp_path: Path) -> None:
    _catalogo(sessao)
    pedidos: list[httpx.Request] = []

    def steam(pedido: httpx.Request) -> httpx.Response:
        pedidos.append(pedido)
        if pedido.url.path.startswith("/market/listings/"):
            # Página de anúncios: o JSON dos itens vem escapado dentro do HTML.
            return httpx.Response(200, text='<script>{\\"icon_url\\":\\"abc-123_X\\"}</script>')
        return _resposta([["Nov 01 2026 01: +0", 1.5, "20"]])

    resumo = coletar(
        lambda: nullcontext(sessao),
        _mercado(steam),
        tmp_path,
        AGORA,
        somente=["Taunt: The Schadenfreude", KEY],
    )

    assert resumo.itens_ok == 2
    historicos = [p for p in pedidos if p.url.path == "/market/pricehistory/"]
    assert sorted(p.url.params["market_hash_name"] for p in historicos) == [
        KEY,
        "Taunt: The Schadenfreude",
    ]
    taunt = sessao.scalars(
        select(Item).where(Item.market_hash_name == "Taunt: The Schadenfreude")
    ).one()
    assert (taunt.appid, taunt.nome) == (440, "Taunt: The Schadenfreude")
    assert _serie(sessao, taunt.id)
    assert taunt.icon_url == "https://community.cloudflare.steamstatic.com/economy/image/abc-123_X"
    assert "/listings/440/Taunt%3A%20The%20Schadenfreude" in str(pedidos[-1].url)
    assert _ultima_execucao(sessao).itens_novos == 1


def test_item_novo_sem_vendas_nao_fica_no_catalogo(sessao: Session, tmp_path: Path) -> None:
    _catalogo(sessao)
    respostas = iter(
        [
            _resposta([["Nov 01 2026 01: +0", 2.2, "50"]]),
            _resposta([]),
            # Página de anúncios da Key, sem ícone: o item fica sem imagem, sem erro.
            httpx.Response(200, text="<html></html>"),
        ]
    )

    resumo = coletar(
        lambda: nullcontext(sessao),
        _mercado(lambda _: next(respostas)),
        tmp_path,
        AGORA,
        somente=[KEY, "Nome Errado"],
    )

    assert resumo.falhas == {"Nome Errado": "nenhuma venda antes de hoje"}
    assert (
        sessao.scalars(select(Item).where(Item.market_hash_name == "Nome Errado")).first() is None
    )
    assert sessao.scalars(select(Item).where(Item.market_hash_name == KEY)).one().icon_url is None
    # O item que saiu do catálogo não conta como novo, mas a falha dele fica registrada.
    execucao = _ultima_execucao(sessao)
    assert (execucao.itens_novos, execucao.itens_falha) == (0, 1)
    assert execucao.status is StatusExecucao.PARCIAL
    assert execucao.falhas[0].market_hash_name == "Nome Errado"


# --- banco só no começo e no fim ----------------------------------------------------------


class _Banco:
    """Abre a sessão do teste contando as vezes, ou falha como o Neon sem cota."""

    def __init__(self, sessao: Session, falhas: list[bool] | None = None) -> None:
        self.sessao, self.falhas, self.aberto, self.vezes = sessao, falhas or [], False, 0

    def __call__(self):
        return self

    def __enter__(self) -> Session:
        self.vezes += 1
        if self.falhas and self.falhas.pop(0):
            raise OperationalError("select 1", {}, Exception("exceeded the quota"))
        self.aberto = True
        return self.sessao

    def __exit__(self, *_: object) -> None:
        self.aberto = False


def test_o_banco_fica_fechado_enquanto_baixa_da_steam(sessao: Session, tmp_path: Path) -> None:
    _catalogo(sessao)
    banco = _Banco(sessao)
    aberto_no_pedido: list[bool] = []

    def steam(_: httpx.Request) -> httpx.Response:
        aberto_no_pedido.append(banco.aberto)
        return _resposta([["Nov 01 2026 01: +0", 2.2, "50"]])

    resumo = coletar(banco, _mercado(steam), tmp_path, AGORA)

    assert aberto_no_pedido == [False, False]
    assert banco.vezes == 2
    assert resumo.itens_ok == 2
    assert _ultima_execucao(sessao).iniciada_em == AGORA


def test_banco_fora_do_ar_guarda_no_pc_e_a_proxima_execucao_envia(
    sessao: Session, tmp_path: Path
) -> None:
    ids = _catalogo(sessao)
    pedidos: list[str] = []
    esperas: list[float] = []

    def steam(pedido: httpx.Request) -> httpx.Response:
        if "pricehistory" in pedido.url.path:
            pedidos.append(pedido.url.params["market_hash_name"])
            return _resposta([["Nov 01 2026 01: +0", 2.2, "50"]])
        return httpx.Response(200, text="<html></html>")

    def rodar(falhas: list[bool]):
        return coletar(
            _Banco(sessao, falhas),
            _mercado(steam),
            tmp_path,
            AGORA,
            [KEY, CAIXA],
            pendentes=True,
            esperar=esperas.append,
        )

    primeira = rodar([True] * 4)
    assert (primeira.baixados, primeira.itens_ok, primeira.banco_fora) == (2, 0, True)
    assert len(esperas) == 2
    assert len(arquivos(tmp_path, TF2)) == 2

    # Ainda fora do ar, no mesmo dia: nada de pedir outra vez à Steam.
    segunda = rodar([True] * 4)
    assert (segunda.baixados, segunda.banco_fora) == (0, True)
    assert sorted(pedidos) == sorted([KEY, CAIXA])

    terceira = rodar([])
    assert (terceira.itens_ok, terceira.banco_fora) == (2, False)
    assert len(pedidos) == 2
    assert _serie(sessao, ids[KEY]) and _serie(sessao, ids[CAIXA])
    assert not arquivos(tmp_path, TF2)
    assert _ultima_execucao(sessao).status is StatusExecucao.PARCIAL


def test_banco_que_cai_uma_vez_no_fim_e_tentado_de_novo(sessao: Session, tmp_path: Path) -> None:
    ids = _catalogo(sessao)
    esperas: list[float] = []

    resumo = coletar(
        _Banco(sessao, [False, True]),
        _mercado(lambda _: _resposta([["Nov 01 2026 01: +0", 2.2, "50"]])),
        tmp_path,
        AGORA,
        esperar=esperas.append,
    )

    assert len(esperas) == 1
    assert (resumo.itens_ok, resumo.banco_fora) == (2, False)
    assert _serie(sessao, ids[KEY])


def test_sobra_enviada_conta_mesmo_se_a_steam_recusa_o_resto(
    sessao: Session, tmp_path: Path
) -> None:
    _catalogo(sessao)
    respostas = iter([_resposta([["Nov 01 2026 01: +0", 2.2, "50"]]), httpx.Response(429)])
    fora = [False, True, True, True]
    coletar(
        _Banco(sessao, fora),
        _mercado(lambda _: next(respostas)),
        tmp_path,
        AGORA,
        esperar=lambda _: None,
    )

    resumo = coletar(
        _Banco(sessao), _mercado(lambda _: httpx.Response(429)), tmp_path, AGORA, pendentes=True
    )

    assert (resumo.itens_ok, resumo.baixados) == (1, 0)
    assert isinstance(resumo.interrupcao, LimiteDaSteamError)


def test_arquivo_estragado_e_posto_de_lado(tmp_path: Path) -> None:
    (tmp_path / "440").mkdir()
    ruim = tmp_path / "440" / "abc.json.gz"
    ruim.write_bytes(b"pela metade")

    assert ler(ruim) is None
    assert arquivos(tmp_path, TF2) == []


def test_dia_que_nao_mudou_nao_e_regravado(sessao: Session) -> None:
    ids = _catalogo(sessao)
    dias = [date(2026, 10, 30), date(2026, 10, 31), date(2026, 11, 1)]
    antes = datetime(2026, 11, 2, 12, 0, tzinfo=UTC)
    substituir_series(
        sessao, [PrecoDia(ids[KEY], d, Decimal("2.2"), 5, False, antes) for d in dias]
    )
    outro = PrecoDia(ids[CAIXA], dias[0], Decimal("0.03"), 1, False, antes)
    substituir_series(sessao, [outro])

    # O dia 30 saiu da fonte, o 31 mudou de preço e o 1º continua igual; o dia 2 é novo.
    substituir_series(
        sessao,
        [
            PrecoDia(ids[KEY], dias[1], Decimal("2.5"), 5, False, AGORA),
            PrecoDia(ids[KEY], dias[2], Decimal("2.2"), 5, False, AGORA),
            PrecoDia(ids[KEY], date(2026, 11, 2), Decimal("2.3"), 5, False, AGORA),
        ],
    )

    consulta = select(PrecoDiario).where(PrecoDiario.item_id == ids[KEY])
    linhas = {p.data: (p.preco, p.coletado_em) for p in sessao.scalars(consulta)}
    assert linhas == {
        dias[1]: (Decimal("2.5000"), AGORA),
        dias[2]: (Decimal("2.2000"), antes),
        date(2026, 11, 2): (Decimal("2.3000"), AGORA),
    }
    # O item que não veio no lote fica como estava.
    assert _serie(sessao, ids[CAIXA]) == {dias[0]: Decimal("0.0300")}


def test_dia_gravado_antes_de_acabar_ganha_a_data_de_coleta_nova(sessao: Session) -> None:
    ids = _catalogo(sessao)
    dia = date(2026, 11, 2)
    no_meio_do_dia = datetime(2026, 11, 2, 12, 0, tzinfo=UTC)
    gravar_precos(sessao, [PrecoDia(ids[KEY], dia, Decimal("2.2"), 5, False, no_meio_do_dia)])

    substituir_series(sessao, [PrecoDia(ids[KEY], dia, Decimal("2.2"), 5, False, AGORA)])

    coletado = sessao.scalar(
        text("select coletado_em from preco_diario where item_id = :i"), {"i": ids[KEY]}
    )
    assert coletado == AGORA
