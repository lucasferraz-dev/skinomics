"""Placar: as previsões que já venceram, comparadas com o preço que o item teve de fato.

Direção é a mesma régua da leitura do modelo no site: variação dentro de 1% conta como "fica".
Itens no piso da Steam (US$ 0,03) ficam de fora: dali o preço quase não tem para onde ir, e cada
um seria um acerto de graça. Quando um dia teve mais de uma previsão do mesmo item no mesmo
horizonte (modelo trocado no meio do dia), vale a última gerada, que foi a que o site mostrou.
"""

from collections import defaultdict
from datetime import timedelta

from sqlalchemy import Integer, cast, literal_column, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.orm import Session

from app.models import Item, ModeloVersao, PrecoDiario, Previsao
from app.schemas.placar import Placar, PrevisaoConferida, RodadaPlacar
from app.schemas.previsao import HorizontePrevisao

MARGEM_PARADO = 0.01
PRECO_PISO = 0.035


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
        )
        .join(ModeloVersao, ModeloVersao.id == Previsao.modelo_id)
        .where(ModeloVersao.horizonte == int(horizonte), Previsao.preco_base > PRECO_PISO)
        .ext(distinct_on(Previsao.item_id, Previsao.data_base))
        .order_by(Previsao.item_id, Previsao.data_base, Previsao.gerada_em.desc())
        .subquery()
    )
    data_alvo = ultimas.c.data_base + cast(literal_column(str(int(horizonte))), Integer)
    consulta = (
        select(ultimas, PrecoDiario.preco.label("preco_real"), Item)
        .select_from(ultimas)
        .join(
            PrecoDiario,
            (PrecoDiario.item_id == ultimas.c.item_id) & (PrecoDiario.data == data_alvo),
        )
        .join(Item, Item.id == ultimas.c.item_id)
    )
    if appid is not None:
        consulta = consulta.where(Item.appid == appid)
    linhas = sessao.execute(consulta.order_by(ultimas.c.data_base.desc(), Item.nome, Item.id)).all()

    conferidas: list[PrevisaoConferida] = []
    por_rodada: dict = defaultdict(lambda: [0, 0, 0, 0])
    com_faixa = dentro = 0
    for linha in linhas:
        base, previsto, real = (
            float(linha.preco_base),
            float(linha.preco_previsto),
            float(linha.preco_real),
        )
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
        conferidas.append(
            PrevisaoConferida(
                item_id=linha.Item.id,
                appid=linha.Item.appid,
                nome=linha.Item.nome,
                icon_url=linha.Item.icon_url,
                raridade=linha.Item.raridade,
                data_base=linha.data_base,
                data_alvo=linha.data_base + timedelta(days=int(horizonte)),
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
