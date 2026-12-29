from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, Response, status
from sqlalchemy import Row

from app.api.auth import SessaoDep, UsuarioDep
from app.auth.sessoes import ContaApagadaError
from app.consultas import meus_itens as consultas
from app.consultas.itens import SEM_VENDA_DIAS
from app.consultas.previsoes import limite_de_validade
from app.models import Item, Posicao
from app.schemas.item import ItemResumo
from app.schemas.meus_itens import (
    ID_MAXIMO,
    DadosPosicao,
    MeusItens,
    NovaPosicao,
    PosicaoResumo,
    PrevisaoPosicao,
)
from app.schemas.previsao import HorizontePrevisao
from app.servicos.posicoes import Contas, calcular, em_dolar, somar

router = APIRouter(prefix="/meus-itens", tags=["meus itens"])

PosicaoId = Annotated[int, Path(ge=1, le=ID_MAXIMO)]


def _opcional(valor: Decimal | None) -> float | None:
    return None if valor is None else float(valor)


def _previsao(linha: Row) -> PrevisaoPosicao:
    base = linha.data_base
    if base is None:
        return PrevisaoPosicao(disponivel=False)
    venda = linha.venda_antes_da_previsao
    if venda is None or venda < base - timedelta(days=SEM_VENDA_DIAS):
        # Mesma regra de consultas/previsoes.py: sem venda, o modelo só repete o último preço.
        return PrevisaoPosicao(disponivel=False, data_base=base)
    return PrevisaoPosicao(
        disponivel=True,
        data_base=base,
        data_alvo=base + timedelta(days=HorizontePrevisao.SEMANA),
        preco_base=float(linha.preco_base),
        preco_previsto=float(linha.preco_previsto),
        intervalo_inferior=_opcional(linha.intervalo_inferior),
        intervalo_superior=_opcional(linha.intervalo_superior),
        incerteza_elevada=linha.incerteza_elevada or linha.historico_curto,
        desatualizada=base < limite_de_validade(),
    )


def _contas(linha: Row) -> Contas:
    posicao: Posicao = linha[0]
    return calcular(
        posicao.quantidade,
        posicao.valor_pago_usd,
        linha.preco_atual,
        data_ultima_venda=linha.data_ultima_venda,
        volume_7d=linha.volume_7d,
        hoje=datetime.now(UTC).date(),
    )


def _resumo(linha: Row, contas: Contas) -> PosicaoResumo:
    posicao: Posicao = linha[0]
    return PosicaoResumo(
        id=posicao.id,
        item=ItemResumo.model_validate(linha),
        quantidade=posicao.quantidade,
        valor_pago=float(posicao.valor_pago),
        moeda=posicao.moeda,
        cotacao=_opcional(posicao.cotacao),
        valor_pago_usd=float(posicao.valor_pago_usd),
        data_compra=posicao.data_compra,
        criado_em=posicao.criado_em,
        preco_equilibrio=float(contas.preco_equilibrio),
        situacao_preco=contas.situacao,
        pago=float(contas.pago),
        valor_agora=_opcional(contas.valor_agora),
        liquido=_opcional(contas.liquido),
        resultado=_opcional(contas.resultado),
        previsao=_previsao(linha),
    )


def _preencher(posicao: Posicao, dados: DadosPosicao) -> None:
    valor = Decimal(str(dados.valor_pago))
    cotacao = None if dados.cotacao is None else Decimal(str(dados.cotacao))
    posicao.quantidade = dados.quantidade
    posicao.valor_pago = valor
    posicao.moeda = dados.moeda
    posicao.cotacao = cotacao
    posicao.valor_pago_usd = em_dolar(valor, cotacao)
    posicao.data_compra = dados.data_compra


def _uma(sessao: SessaoDep, usuario_id: int, posicao_id: int) -> PosicaoResumo:
    [linha] = consultas.listar(sessao, usuario_id, posicao_id)
    return _resumo(linha, _contas(linha))


@router.get("")
def listar(sessao: SessaoDep, usuario: UsuarioDep) -> MeusItens:
    """Compras do usuário logado, as mais recentes primeiro, com a soma das que têm preço."""
    linhas = consultas.listar(sessao, usuario.id)
    contas = [_contas(linha) for linha in linhas]
    return MeusItens(
        posicoes=[_resumo(linha, conta) for linha, conta in zip(linhas, contas, strict=True)],
        totais=somar(contas),
    )


@router.post("", status_code=status.HTTP_201_CREATED)
def criar(sessao: SessaoDep, usuario: UsuarioDep, nova: NovaPosicao) -> PosicaoResumo:
    """Registra uma compra. O mesmo item pode ter várias, cada uma com o seu preço."""
    if sessao.get(Item, nova.item_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "item não encontrado")
    posicao = Posicao(usuario_id=usuario.id, item_id=nova.item_id)
    _preencher(posicao, nova)
    try:
        consultas.criar(sessao, posicao)
    except ContaApagadaError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "login necessário") from None
    except consultas.LimiteDePosicoesError:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"Cada conta tem até {consultas.LIMITE_POSICOES} compras. "
            "Apague uma para registrar outra.",
        ) from None
    return _uma(sessao, usuario.id, posicao.id)


@router.put("/{posicao_id}")
def editar(
    sessao: SessaoDep, usuario: UsuarioDep, posicao_id: PosicaoId, dados: DadosPosicao
) -> PosicaoResumo:
    """Troca os dados da compra; o item não muda."""
    posicao = consultas.buscar(sessao, usuario.id, posicao_id)
    if posicao is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "compra não encontrada")
    _preencher(posicao, dados)
    sessao.flush()
    resumo = _uma(sessao, usuario.id, posicao_id)
    sessao.commit()
    return resumo


@router.delete("/{posicao_id}", status_code=status.HTTP_204_NO_CONTENT)
def remover(sessao: SessaoDep, usuario: UsuarioDep, posicao_id: PosicaoId) -> Response:
    posicao = consultas.buscar(sessao, usuario.id, posicao_id)
    if posicao is not None:
        consultas.remover(sessao, posicao)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
