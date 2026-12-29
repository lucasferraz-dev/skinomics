from collections import defaultdict
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import Date, Row, case, cast, func, or_, select, tuple_
from sqlalchemy.orm import Session

from app.consultas.itens import SEM_VENDA_DIAS, ultima_venda, ultimo_preco
from app.consultas.previsoes import limite_de_validade
from app.models import Item, ModeloAtivo, ModeloVersao, PrecoDiario, Previsao
from app.schemas.oportunidade import Oportunidade, RankingOportunidades
from app.schemas.previsao import HorizontePrevisao
from app.servicos.decisao import LARGURA_MAXIMA, PRECO_PISO, VOLUME_MINIMO
from app.servicos.risco_oportunidade import PontoRisco, avaliar_risco
from app.servicos.taxa_steam import valor_liquido


def _confiavel(avaliado: Row) -> bool:
    """O mesmo corte que deixa a leitura do modelo em branco na página do item (sinal.ts).

    Quase sem venda, no menor preço da Steam ou com a faixa larga demais, a margem é ruído. Previsão
    sem faixa (modelo antigo) fica, com risco alto.
    """
    return (
        avaliado.preco > PRECO_PISO
        and avaliado.vendas_7d >= VOLUME_MINIMO
        and (avaliado.largura is None or avaliado.largura <= LARGURA_MAXIMA)
    )


def listar_oportunidades(
    sessao: Session,
    horizonte: HorizontePrevisao,
    pagina: int,
    por_pagina: int,
    *,
    appid: int,
) -> RankingOportunidades:
    ontem = datetime.now(UTC).date() - timedelta(days=1)
    resposta = RankingOportunidades(
        itens=[], appid=appid, horizonte=horizonte, pagina=pagina, por_pagina=por_pagina
    )
    modelo = sessao.scalar(
        select(ModeloVersao)
        .join(ModeloAtivo, ModeloAtivo.modelo_id == ModeloVersao.id)
        .where(
            ModeloAtivo.appid == appid,
            ModeloAtivo.horizonte == horizonte,
            ModeloVersao.appid == appid,
            ModeloVersao.horizonte == horizonte,
        )
    )
    if modelo is None:
        resposta.motivo = "sem_modelo_ativo"
        return resposta
    resposta.modelo_versao = modelo.id
    # Só dias completos, inclusive no instante da coleta. Uma linha por item evita duplicatas.
    dia_coleta = cast(func.timezone("UTC", PrecoDiario.coletado_em), Date)
    ultimo = ultimo_preco(
        PrecoDiario.item_id == Item.id, PrecoDiario.data <= ontem, PrecoDiario.data < dia_coleta
    ).lateral("ultimo")
    sobe = Previsao.preco_previsto > ultimo.c.preco
    vendas_da_semana = (
        select(func.sum(PrecoDiario.volume))
        .where(
            PrecoDiario.item_id == Item.id,
            PrecoDiario.data.between(ultimo.c.data - 6, ultimo.c.data),
        )
        .scalar_subquery()
    )
    # Uma linha curta por item do catálogo, numa consulta só: os totais, a ordem e a página saem
    # daqui, sem procurar o último preço de cada item de novo a cada contagem.
    avaliados = sessao.execute(
        select(
            Item.id,
            Previsao.item_id.is_not(None).label("compativel"),
            ultimo.c.data,
            ultimo.c.preco,
            Previsao.preco_previsto,
            (
                (Previsao.intervalo_superior - Previsao.intervalo_inferior)
                / Previsao.preco_previsto
            ).label("largura"),
            # O CASE poupa a soma de quem não entraria no ranking de qualquer jeito.
            case((sobe, vendas_da_semana)).label("vendas_7d"),
        )
        .join(ultimo, ultimo.c.item_id == Item.id)
        .outerjoin(
            Previsao,
            (Previsao.item_id == Item.id)
            & (Previsao.modelo_id == modelo.id)
            & (Previsao.data_base == ultimo.c.data)
            & (func.abs(Previsao.preco_base - ultimo.c.preco) <= Decimal("0.00000001"))
            # Item parado: o "preço atual" é velho e a margem prevista não quer dizer nada.
            & (ultima_venda(Item.id) >= ultimo.c.data - SEM_VENDA_DIAS),
        )
        .where(Item.ativo.is_(True), Item.appid == appid)
    ).all()
    compativeis = [a for a in avaliados if a.compativel]
    resposta.itens_sem_previsao_compativel = len(avaliados) - len(compativeis)
    if not compativeis:
        resposta.motivo = "aguardando_previsoes"
        return resposta
    altas = [a for a in compativeis if a.preco_previsto > a.preco]
    confiaveis = [a for a in altas if _confiavel(a)]
    resposta.itens_pouco_confiaveis = len(altas) - len(confiaveis)
    margens = {
        a.id: (valor_liquido(a.preco_previsto) / a.preco - 1, a.preco_previsto / a.preco - 1)
        for a in confiaveis
    }
    # Pela margem após a taxa: em item de centavos o mínimo da Steam muda a ordem, e assim quem paga
    # a taxa vem sempre antes de quem não paga. A margem bruta e o id desempatam.
    ranking = sorted(confiaveis, key=lambda a: (-margens[a.id][0], -margens[a.id][1], a.id))
    resposta.total = len(ranking)
    if not ranking:
        resposta.motivo = "sem_margem_positiva"
        return resposta
    resposta.total_cobre_taxa = sum(margens[a.id][0] >= 0 for a in ranking)
    resposta.itens_desatualizados = sum(a.data < limite_de_validade() for a in ranking)
    datas = {a.data for a in ranking}
    resposta.data_base = datas.pop() if len(datas) == 1 else None
    inicio = (pagina - 1) * por_pagina
    da_pagina = ranking[inicio : inicio + por_pagina]
    detalhes = {
        item.id: (item, previsao)
        for item, previsao in sessao.execute(
            select(Item, Previsao)
            .join(Previsao, Previsao.item_id == Item.id)
            .where(
                Previsao.modelo_id == modelo.id,
                tuple_(Previsao.item_id, Previsao.data_base).in_(
                    [(a.id, a.data) for a in da_pagina]
                ),
            )
        )
    }
    linhas = [(*detalhes[a.id], *margens[a.id]) for a in da_pagina]
    historicos: dict[int, list[PontoRisco]] = defaultdict(list)
    if linhas:
        # Consulta única da janela de risco dos itens da página; sem consulta por linha.
        pontos = sessao.scalars(
            select(PrecoDiario).where(
                or_(
                    *[
                        (PrecoDiario.item_id == item.id)
                        & PrecoDiario.data.between(
                            previsao.data_base - timedelta(days=30), previsao.data_base
                        )
                        for item, previsao, *_ in linhas
                    ]
                ),
                PrecoDiario.data < dia_coleta,
            )
        )
        for p in pontos:
            historicos[p.item_id].append(PontoRisco(p.data, float(p.preco), p.volume, p.preenchido))
    for posicao, (item, previsao, apos_taxa, margem) in enumerate(linhas, start=inicio + 1):
        risco = avaliar_risco(
            historicos[item.id],
            data_base=previsao.data_base,
            preco_base=float(previsao.preco_base),
            preco_previsto=float(previsao.preco_previsto),
            inferior=float(previsao.intervalo_inferior)
            if previsao.intervalo_inferior is not None
            else None,
            superior=float(previsao.intervalo_superior)
            if previsao.intervalo_superior is not None
            else None,
            historico_curto=previsao.historico_curto,
            incerteza_elevada=previsao.incerteza_elevada,
        )
        alvo = previsao.data_base + timedelta(days=horizonte)
        resposta.itens.append(
            Oportunidade(
                posicao=posicao,
                item_id=item.id,
                appid=item.appid,
                nome=item.nome,
                tipo=item.tipo,
                icon_url=item.icon_url,
                raridade=item.raridade,
                preco_atual=float(previsao.preco_base),
                preco_previsto=float(previsao.preco_previsto),
                margem_estimada=float(margem),
                margem_apos_taxa=float(apos_taxa),
                cobre_taxa=apos_taxa >= 0,
                diferenca_estimada=float(previsao.preco_previsto - previsao.preco_base),
                risco=risco.nivel,
                motivos_risco=risco.motivos,
                volume_medio_7d=risco.volume_medio_7d,
                volatilidade_30d=risco.volatilidade_30d,
                data_base=previsao.data_base,
                desatualizada=previsao.data_base < limite_de_validade(),
                data_alvo=alvo,
                janela_inicio=alvo - timedelta(days=modelo.meia_janela),
                janela_fim=alvo + timedelta(days=modelo.meia_janela),
                gerada_em=previsao.gerada_em,
            )
        )
    return resposta
