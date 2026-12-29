"""Placar: as previsões que já venceram, comparadas com o preço que o item teve de fato.

O "real" é a média do preço na janela em volta da data-alvo, que é o que o modelo promete ("preço
médio estimado", de janela_inicio a janela_fim); uma previsão só entra depois que a janela inteira
tem preço. Direção é a mesma régua da leitura do modelo no site: variação dentro de 1% conta como
"fica". Ao lado vai a régua do teste do treino (só sobe ou cai, ignorando quando nada se mexeu),
para os dois números poderem ser comparados.

Itens no piso da Steam (US$ 0,03) ficam de fora: dali o preço quase não tem para onde ir, e cada
um seria um acerto de graça. Também fica de fora (e é contada) a previsão feita sobre um preço-base
que a coleta depois corrigiu, como no bug que gravou reais no lugar de dólares em out/2026: ela não
diz nada sobre o modelo. Quando um dia teve mais de uma previsão do mesmo item no mesmo horizonte
(modelo trocado no meio do dia), vale a última gerada, que foi a que o site mostrou.
"""

from collections import defaultdict
from datetime import timedelta

from sqlalchemy import Integer, cast, func, literal_column, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.orm import Session

from app.models import Item, ModeloVersao, PrecoDiario, Previsao
from app.schemas.placar import Placar, PrevisaoConferida, RodadaPlacar
from app.schemas.previsao import HorizontePrevisao

MARGEM_PARADO = 0.01
PRECO_PISO = 0.035
# Diferença entre o preço-base da previsão e o da série hoje acima disto = base corrigida depois.
# Revisões normais da Steam mudam centavos; o bug de moeda multiplicava o preço por ~5.
BASE_CORRIGIDA = 0.5


def direcao(de: float, para: float) -> int:
    variacao = para / de - 1
    if variacao > MARGEM_PARADO:
        return 1
    if variacao < -MARGEM_PARADO:
        return -1
    return 0


def montar_placar(
    sessao: Session, horizonte: HorizontePrevisao, appid: int | None, quantas: int
) -> Placar:
    ultimas = (
        select(
            Previsao.item_id,
            Previsao.data_base,
            Previsao.preco_base,
            Previsao.preco_previsto,
            Previsao.intervalo_inferior,
            Previsao.intervalo_superior,
            ModeloVersao.horizonte,
            ModeloVersao.meia_janela,
        )
        .join(ModeloVersao, ModeloVersao.id == Previsao.modelo_id)
        .where(ModeloVersao.horizonte == int(horizonte), Previsao.preco_base > PRECO_PISO)
        .ext(distinct_on(Previsao.item_id, Previsao.data_base))
        .order_by(Previsao.item_id, Previsao.data_base, Previsao.gerada_em.desc())
        .subquery()
    )
    data_alvo = ultimas.c.data_base + cast(literal_column(str(int(horizonte))), Integer)
    janela = (
        select(
            func.avg(PrecoDiario.preco).label("media"),
            func.count().label("dias"),
        )
        .where(
            PrecoDiario.item_id == ultimas.c.item_id,
            PrecoDiario.data.between(
                data_alvo - ultimas.c.meia_janela, data_alvo + ultimas.c.meia_janela
            ),
        )
        .lateral("janela")
    )
    base_na_serie = (
        select(PrecoDiario.preco)
        .where(PrecoDiario.item_id == ultimas.c.item_id, PrecoDiario.data == ultimas.c.data_base)
        .scalar_subquery()
    )
    consulta = (
        select(
            ultimas,
            janela.c.media.label("preco_real"),
            base_na_serie.label("base_na_serie"),
            Item,
        )
        .select_from(ultimas)
        .join(janela, literal_column("true"))
        .join(Item, Item.id == ultimas.c.item_id)
        # Janela completa: um preço por dia, de janela_inicio a janela_fim.
        .where(janela.c.dias == 2 * ultimas.c.meia_janela + 1)
    )
    if appid is not None:
        consulta = consulta.where(Item.appid == appid)
    linhas = sessao.execute(consulta.order_by(ultimas.c.data_base.desc(), Item.nome, Item.id)).all()

    conferidas: list[PrevisaoConferida] = []
    por_rodada: dict = defaultdict(lambda: [0, 0, 0, 0])
    com_faixa = dentro = com_movimento = acertos_movimento = descartadas = 0
    for linha in linhas:
        base, previsto, real = (
            float(linha.preco_base),
            float(linha.preco_previsto),
            float(linha.preco_real),
        )
        if linha.base_na_serie and abs(base / float(linha.base_na_serie) - 1) > BASE_CORRIGIDA:
            descartadas += 1
            continue
        if previsto != base and real != base:
            com_movimento += 1
            acertos_movimento += (previsto > base) == (real > base)
        inferior = float(linha.intervalo_inferior) if linha.intervalo_inferior else None
        superior = float(linha.intervalo_superior) if linha.intervalo_superior else None
        prevista, aconteceu = direcao(base, previsto), direcao(base, real)
        na_faixa = None if inferior is None else inferior <= real <= superior
        rodada = por_rodada[linha.data_base]
        rodada[0] += 1
        rodada[1] += prevista == aconteceu
        if na_faixa is not None:
            com_faixa += 1
            dentro += na_faixa
            rodada[2] += 1
            rodada[3] += na_faixa
        alvo = linha.data_base + timedelta(days=int(horizonte))
        conferidas.append(
            PrevisaoConferida(
                item_id=linha.Item.id,
                appid=linha.Item.appid,
                nome=linha.Item.nome,
                icon_url=linha.Item.icon_url,
                raridade=linha.Item.raridade,
                data_base=linha.data_base,
                data_alvo=alvo,
                janela_inicio=alvo - timedelta(days=linha.meia_janela),
                janela_fim=alvo + timedelta(days=linha.meia_janela),
                preco_base=base,
                preco_previsto=previsto,
                preco_real=real,
                intervalo_inferior=inferior,
                intervalo_superior=superior,
                direcao_prevista=prevista,
                direcao_real=aconteceu,
                acertou_direcao=prevista == aconteceu,
                dentro_da_faixa=na_faixa,
            )
        )

    return Placar(
        horizonte=horizonte,
        appid=appid,
        total=len(conferidas),
        acertos_direcao=sum(c.acertou_direcao for c in conferidas),
        com_faixa=com_faixa,
        dentro_da_faixa=dentro,
        com_movimento=com_movimento,
        acertos_movimento=acertos_movimento,
        descartadas_base_corrigida=descartadas,
        rodadas=[
            RodadaPlacar(
                data_base=dia,
                total=total,
                acertos=acertos,
                com_faixa=com_faixa_dia,
                dentro_da_faixa=dentro_dia,
            )
            for dia, (total, acertos, com_faixa_dia, dentro_dia) in sorted(por_rodada.items())
        ],
        conferidas=conferidas[:quantas],
    )
