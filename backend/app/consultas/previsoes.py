from datetime import UTC, date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.consultas.itens import SEM_VENDA_DIAS
from app.models import Item, ModeloAtivo, ModeloVersao, PrecoDiario, Previsao
from app.schemas.previsao import PrevisaoItem

# A coleta não roda todo dia; dados de até uma semana ainda servem.
VALIDADE_DIAS = 7


def limite_de_validade() -> date:
    """Data-base mais antiga que ainda não conta como desatualizada."""
    return datetime.now(UTC).date() - timedelta(days=VALIDADE_DIAS)


def buscar_previsao(sessao: Session, item_id: int, horizonte: int) -> PrevisaoItem:
    # Cada jogo tem o seu modelo: a previsão de um item de CS2 vem do modelo do CS2.
    appid = sessao.scalar(select(Item.appid).where(Item.id == item_id))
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
    resposta = PrevisaoItem(item_id=item_id, horizonte=horizonte, disponivel=False)
    if modelo is None:
        resposta.motivo = "sem_modelo_ativo"
        return resposta
    resposta.modelo_versao = modelo.id
    resposta.modelo_nome = modelo.nome
    previsao = sessao.scalar(
        select(Previsao)
        .where(Previsao.item_id == item_id, Previsao.modelo_id == modelo.id)
        .order_by(Previsao.data_base.desc())
        .limit(1)
    )
    if previsao is None:
        resposta.motivo = "aguardando_previsao"
        return resposta
    if sem_venda_recente(sessao, item_id, previsao.data_base, resposta):
        # Sem venda, a série é o último preço repetido; o modelo só devolveria esse mesmo preço.
        resposta.motivo = "sem_venda_recente"
        resposta.data_base = previsao.data_base
        return resposta
    resposta.disponivel = True
    resposta.data_base = previsao.data_base
    resposta.data_alvo = previsao.data_base + timedelta(days=horizonte)
    resposta.janela_inicio = resposta.data_alvo - timedelta(days=modelo.meia_janela)
    resposta.janela_fim = resposta.data_alvo + timedelta(days=modelo.meia_janela)
    resposta.preco_base = float(previsao.preco_base)
    resposta.preco_previsto = float(previsao.preco_previsto)
    if previsao.nivel_confianca is not None:
        resposta.intervalo_inferior = float(previsao.intervalo_inferior)
        resposta.intervalo_superior = float(previsao.intervalo_superior)
        resposta.nivel_confianca = float(previsao.nivel_confianca)
        cobertura = modelo.metadados.get("metrics", {}).get("interval_test", {}).get("coverage")
        if type(cobertura) in (int, float) and 0 <= cobertura <= 1:
            resposta.cobertura_teste = cobertura
    resposta.incerteza_elevada = previsao.incerteza_elevada or previsao.historico_curto
    resposta.variacao_prevista = float(previsao.preco_previsto / previsao.preco_base - 1)
    resposta.historico_curto = previsao.historico_curto
    resposta.desatualizada = previsao.data_base < limite_de_validade()
    resposta.gerada_em = previsao.gerada_em
    return resposta


def sem_venda_recente(
    sessao: Session, item_id: int, data_base: date, resposta: PrevisaoItem
) -> bool:
    """O item tem série de preços, mas nenhuma venda real nos SEM_VENDA_DIAS antes da data-base."""
    tem_serie = sessao.scalar(
        select(PrecoDiario.data)
        .where(PrecoDiario.item_id == item_id, PrecoDiario.data <= data_base)
        .limit(1)
    )
    if tem_serie is None:
        return False
    resposta.data_ultima_venda = sessao.scalar(
        select(PrecoDiario.data)
        .where(
            PrecoDiario.item_id == item_id,
            PrecoDiario.data <= data_base,
            PrecoDiario.preenchido.is_(False),
        )
        .order_by(PrecoDiario.data.desc())
        .limit(1)
    )
    ultima = resposta.data_ultima_venda
    return ultima is None or ultima < data_base - timedelta(days=SEM_VENDA_DIAS)
