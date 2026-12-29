"""Movimentos fora do comum do último dia completo de cada item (a conta é de servicos/movimentos).

Os dados mudam uma vez por dia, então o resultado fica na memória do processo e só é refeito quando
o último dia do banco muda ou ganha itens. A coleta leva horas e grava item a item: cada jogo só
passa para o dia novo quando a maior parte dos itens já o tem, senão uma mudança do mercado todo
pareceria coisa dos poucos itens que chegaram primeiro.
"""

from collections import Counter
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from math import ceil
from threading import Lock
from time import monotonic

from sqlalchemy import Date, Double, Lateral, Row, Select, cast, func, literal_column, select
from sqlalchemy.dialects.postgresql import aggregate_order_by
from sqlalchemy.orm import Session

from app.models import Item, PrecoDiario
from app.schemas.movimentos import (
    JogoComparado,
    MovimentoEmMassa,
    MovimentoItem,
    Movimentos,
    TipoMovimento,
)
from app.servicos.movimentos import (
    JANELA_DIAS,
    JANELAS_DE_PRECO,
    PRECO_PISO,
    VENDAS_MINIMAS_POR_DIA,
    PontoDia,
    detectar_movimentos,
)

DIAS_DA_LINHA = 30
# Item cuja coleta falhou por mais que isto não entra: o "último dia" dele já não é notícia.
ATRASO_MAXIMO_DIAS = 3
DESATUALIZADO_DIAS = 2
# Parte dos itens do jogo que precisa ter o dia novo para ele valer.
FRACAO_DO_DIA = 0.8
# Item com a coleta mais atrasada que isto em relação à maioria sai dessa conta, para não prender o
# jogo num dia velho.
ITEM_ABANDONADO_DIAS = 7
# Muitos itens do jogo saindo do normal de uma vez é o mercado todo ou uma coleta ruim. A fração só
# decide no CS2, com uns 340 itens comparados; o TF2 tem uns 15, e nele o que vale é o mínimo de 10.
FRACAO_EM_MASSA = 0.10
MINIMO_EM_MASSA = 10
# Durante a coleta a contagem do dia muda a cada item: não refaz a conta mais vezes que isto.
INTERVALO_MINIMO_S = 600
# Uma série regravada no mesmo dia não muda a contagem; este prazo a pega.
VALIDADE_S = 6 * 3600


@dataclass(frozen=True)
class _Calculado:
    chave: tuple[date, int]
    em: float
    resultado: Movimentos


_trava = Lock()
_ultimo: _Calculado | None = None


def limpar_cache() -> None:
    global _ultimo
    _ultimo = None


def listar_movimentos(
    sessao: Session, appid: int | None = None, tipo: TipoMovimento | None = None
) -> Movimentos:
    hoje = datetime.now(UTC).date()
    ontem = hoje - timedelta(days=1)
    chave = _dia_mais_recente(sessao, ontem)
    # Devolve a conexão ao pool antes de esperar a conta de outro pedido: com o pool cheio de
    # pedidos parados aqui, nenhuma outra rota conseguiria falar com o banco.
    sessao.commit()
    if chave is None:
        return Movimentos(jogos=[], itens=[], em_massa=[])
    tudo = _em_cache(sessao, chave, ontem)

    def do_filtro(m: MovimentoItem | MovimentoEmMassa) -> bool:
        return (appid is None or m.appid == appid) and (tipo is None or m.tipo == tipo)

    return Movimentos(
        jogos=[
            # O resultado pode ter sido calculado ontem; o atraso é sempre contra hoje.
            j.model_copy(update={"desatualizado": (hoje - j.data).days > DESATUALIZADO_DIAS})
            for j in tudo.jogos
            if appid is None or j.appid == appid
        ],
        itens=[m for m in tudo.itens if do_filtro(m)],
        em_massa=[m for m in tudo.em_massa if do_filtro(m)],
    )


def _dia_mais_recente(sessao: Session, ontem: date) -> tuple[date, int] | None:
    """O último dia com preço e quantos itens já o têm. Lê só as linhas desse dia, pelo índice."""
    ultimo = select(func.max(PrecoDiario.data)).where(PrecoDiario.data <= ontem).scalar_subquery()
    linha = sessao.execute(
        select(PrecoDiario.data, func.count())
        .where(PrecoDiario.data == ultimo)
        .group_by(PrecoDiario.data)
    ).one_or_none()
    return None if linha is None else (linha[0], linha[1])


def _em_cache(sessao: Session, chave: tuple[date, int], ontem: date) -> Movimentos:
    global _ultimo
    if (guardado := _ultimo) is not None and _serve(guardado, chave):
        return guardado.resultado
    # Quem chega durante a conta recebe o resultado anterior; só espera quando não há nenhum.
    if not _trava.acquire(blocking=guardado is None):
        return guardado.resultado
    try:
        if (guardado := _ultimo) is None or not _serve(guardado, chave):
            guardado = _Calculado(chave, monotonic(), _calcular(sessao, ontem))
            _ultimo = guardado
        return guardado.resultado
    finally:
        _trava.release()


def _serve(guardado: _Calculado, chave: tuple[date, int]) -> bool:
    prazo = VALIDADE_S if guardado.chave == chave else INTERVALO_MINIMO_S
    return monotonic() - guardado.em < prazo


def dia_do_jogo(ultimos: Sequence[date]) -> date:
    """O dia mais novo que FRACAO_DO_DIA dos itens já alcançou, dado o último dia de cada um."""
    ordenados = sorted(ultimos, reverse=True)
    maioria = ordenados[len(ordenados) // 2]
    vivos = [d for d in ordenados if d >= maioria - timedelta(days=ITEM_ABANDONADO_DIAS)]
    return vivos[ceil(FRACAO_DO_DIA * len(vivos)) - 1]


def em_massa(itens: int, avaliados: int) -> bool:
    return itens >= MINIMO_EM_MASSA and itens >= FRACAO_EM_MASSA * avaliados


def _calcular(sessao: Session, ontem: date) -> Movimentos:
    jogos: list[JogoComparado] = []
    achados: list[MovimentoItem] = []
    movidos: list[MovimentoEmMassa] = []
    for appid, ultimos in sessao.execute(_ultimos_dias(ontem)):
        dia = dia_do_jogo(ultimos)
        linhas = sessao.execute(_series(appid, dia)).all()
        jogos.append(
            JogoComparado(appid=appid, data=dia, desatualizado=False, avaliados=len(linhas))
        )
        do_jogo = [m for linha in linhas for m in _movimentos_da_linha(linha)]
        for tipo, itens in Counter(m.tipo for m in do_jogo).items():
            if em_massa(itens, len(linhas)):
                movidos.append(
                    MovimentoEmMassa(
                        appid=appid, tipo=tipo, data=dia, itens=itens, avaliados=len(linhas)
                    )
                )
                for m in do_jogo:
                    m.em_massa = m.em_massa or m.tipo == tipo
        achados += do_jogo
    achados.sort(key=lambda m: (-m.escore, m.item_id))
    movidos.sort(key=lambda m: (m.appid, m.tipo))
    return Movimentos(jogos=jogos, itens=achados, em_massa=movidos)


def _movimentos_da_linha(linha: Row) -> list[MovimentoItem]:
    pontos = [
        PontoDia(linha.ultimo - timedelta(days=atras), preco, volume, preenchido)
        for atras, preco, volume, preenchido in zip(
            linha.atras, linha.precos, linha.volumes, linha.preenchidos, strict=True
        )
    ]
    recentes = pontos[-DIAS_DA_LINHA:]
    return [
        MovimentoItem(
            item_id=linha.id,
            appid=linha.appid,
            nome=linha.nome,
            icon_url=linha.icon_url,
            raridade=linha.raridade,
            tipo=m.tipo,
            data=m.data,
            dias=m.dias,
            antes=m.antes,
            depois=m.depois,
            variacao=m.variacao,
            normal_ate=m.normal_ate,
            escore=m.escore,
            dias_comparados=m.dias_comparados,
            serie=[p.preco if m.tipo == "preco" else p.volume for p in recentes],
        )
        for m in detectar_movimentos(pontos)
    ]


def _ultimo_dia_completo(limite: date) -> Lateral:
    """A linha mais nova do item até `limite`; dia coletado antes de terminar não conta."""
    dia_coleta = cast(func.timezone("UTC", PrecoDiario.coletado_em), Date)
    return (
        select(PrecoDiario.data, PrecoDiario.preco, PrecoDiario.volume, PrecoDiario.preenchido)
        .where(
            PrecoDiario.item_id == Item.id,
            PrecoDiario.data <= limite,
            PrecoDiario.data < dia_coleta,
        )
        .order_by(PrecoDiario.data.desc())
        .limit(1)
        .lateral("ultimo")
    )


def _ultimos_dias(ontem: date) -> Select:
    """Por jogo, o último dia completo de cada item ativo."""
    ultimo = _ultimo_dia_completo(ontem)
    return (
        select(Item.appid, func.array_agg(ultimo.c.data))
        .select_from(Item)
        .join(ultimo, literal_column("true"))
        .where(Item.ativo)
        .group_by(Item.appid)
        .order_by(Item.appid)
    )


def _series(appid: int, dia: date) -> Select:
    """Uma linha por item, com a janela em listas: 650 linhas em vez de 60 mil.

    Item sem venda bastante no último dia, ou no piso da Steam, nunca seria marcado: nem é lido.
    """
    ultimo = _ultimo_dia_completo(dia)

    def lista(coluna):
        return func.array_agg(aggregate_order_by(coluna, PrecoDiario.data))

    janela = (
        select(
            lista(ultimo.c.data - PrecoDiario.data).label("atras"),
            lista(cast(PrecoDiario.preco, Double)).label("precos"),
            lista(PrecoDiario.volume).label("volumes"),
            lista(PrecoDiario.preenchido).label("preenchidos"),
        )
        .where(
            PrecoDiario.item_id == Item.id,
            PrecoDiario.data <= ultimo.c.data,
            PrecoDiario.data >= ultimo.c.data - (JANELA_DIAS + max(JANELAS_DE_PRECO)),
        )
        .lateral("janela")
    )
    return (
        select(
            Item.id,
            Item.appid,
            Item.nome,
            Item.icon_url,
            Item.raridade,
            ultimo.c.data.label("ultimo"),
            janela,
        )
        .select_from(Item)
        .join(ultimo, literal_column("true"))
        .join(janela, literal_column("true"))
        .where(
            Item.ativo,
            Item.appid == appid,
            ultimo.c.data >= dia - timedelta(days=ATRASO_MAXIMO_DIAS),
            ultimo.c.preenchido.is_(False),
            ultimo.c.volume >= VENDAS_MINIMAS_POR_DIA,
            ultimo.c.preco > PRECO_PISO,
        )
        .order_by(Item.id)
    )
