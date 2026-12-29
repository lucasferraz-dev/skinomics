from collections.abc import Sequence

from sqlalchemy import Row, func, select
from sqlalchemy.orm import Session, aliased

from app.auth.sessoes import travar_usuario
from app.consultas.itens import resumo_dos_itens
from app.models import ModeloAtivo, Posicao, PrecoDiario, Previsao
from app.schemas.previsao import HorizontePrevisao

# Teto por usuário: cabe quem compra bastante, e a página continua saindo de uma consulta leve.
LIMITE_POSICOES = 200


class LimiteDePosicoesError(Exception):
    pass


def listar(sessao: Session, usuario_id: int, posicao_id: int | None = None) -> Sequence[Row]:
    """Compras do usuário com o resumo do item e a última previsão de 7 dias, numa consulta só."""
    resumo = resumo_dos_itens()
    # A última previsão do modelo ativo do jogo, como em consultas/previsoes.py.
    previsao = (
        select(
            Previsao.data_base,
            Previsao.preco_base,
            Previsao.preco_previsto,
            Previsao.intervalo_inferior,
            Previsao.intervalo_superior,
            Previsao.incerteza_elevada,
            Previsao.historico_curto,
        )
        .where(Previsao.item_id == Posicao.item_id, Previsao.modelo_id == ModeloAtivo.modelo_id)
        .order_by(Previsao.data_base.desc())
        .limit(1)
        .lateral("previsao")
    )
    preco = aliased(PrecoDiario)
    venda_antes_da_previsao = (
        select(preco.data)
        .where(
            preco.item_id == Posicao.item_id,
            preco.data <= previsao.c.data_base,
            preco.preenchido.is_(False),
        )
        .order_by(preco.data.desc())
        .limit(1)
        .scalar_subquery()
    )
    consulta = (
        select(Posicao, resumo, previsao, venda_antes_da_previsao.label("venda_antes_da_previsao"))
        .join(resumo, resumo.c.id == Posicao.item_id)
        .outerjoin(
            ModeloAtivo,
            (ModeloAtivo.appid == resumo.c.appid)
            & (ModeloAtivo.horizonte == HorizontePrevisao.SEMANA),
        )
        .outerjoin(previsao, ModeloAtivo.modelo_id.is_not(None))
        .where(Posicao.usuario_id == usuario_id)
        .order_by(Posicao.criado_em.desc(), Posicao.id.desc())
    )
    if posicao_id is not None:
        consulta = consulta.where(Posicao.id == posicao_id)
    return sessao.execute(consulta).all()


def buscar(sessao: Session, usuario_id: int, posicao_id: int) -> Posicao | None:
    # Compra de outra pessoa é tratada como inexistente, sem dizer que ela existe.
    return sessao.scalar(
        select(Posicao)
        .where(Posicao.id == posicao_id, Posicao.usuario_id == usuario_id)
        # Quem busca vai mudar ou apagar: outra aba apagando ao mesmo tempo espera a vez.
        .with_for_update()
    )


def criar(sessao: Session, posicao: Posicao) -> None:
    travar_usuario(sessao, posicao.usuario_id)
    quantidade = sessao.scalar(select(func.count()).where(Posicao.usuario_id == posicao.usuario_id))
    if quantidade >= LIMITE_POSICOES:
        raise LimiteDePosicoesError
    sessao.add(posicao)
    sessao.commit()


def remover(sessao: Session, posicao: Posicao) -> None:
    sessao.delete(posicao)
    sessao.commit()
