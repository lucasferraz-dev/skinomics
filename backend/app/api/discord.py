"""
Rota que o Discord chama a cada comando do bot (o "Interactions Endpoint URL" do app no Discord).

O Discord exige resposta em até 3 segundos. O /ajuda e o autocompletar respondem na hora; o /preco
e o /oportunidades respondem "pensando…" e completam a mensagem logo depois, em segundo plano, para
um banco acordando não estourar o prazo.
"""

import asyncio
import json
import logging
from collections.abc import Callable
from contextlib import AbstractContextManager
from datetime import timedelta
from typing import Annotated, Any

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import and_, case, or_, select
from sqlalchemy.orm import Session

from app.coleta.steam import TF2
from app.consultas import itens as consultas
from app.consultas.oportunidades import listar_oportunidades
from app.consultas.previsoes import buscar_previsao
from app.core.config import get_settings
from app.db.session import SessionLocal
from app.discord import cliente
from app.discord.assinatura import assinatura_valida
from app.discord.mensagens import (
    idioma_do,
    mensagem_ajuda,
    mensagem_erro,
    mensagem_oportunidades,
    mensagem_preco,
)
from app.schemas.item import ItemResumo
from app.schemas.previsao import HorizontePrevisao

router = APIRouter(prefix="/discord", tags=["discord"])
log = logging.getLogger(__name__)

PING, COMANDO, AUTOCOMPLETAR = 1, 2, 4
PONG, MENSAGEM, MENSAGEM_ADIADA, SUGESTOES = 1, 4, 5, 8
# O Discord dá 3 s para a primeira resposta. Se a mensagem ficar pronta antes disto, vai direto;
# senão, responde "pensando…" e completa depois. A folga de 0,5 s cobre a rede até o Discord.
PRAZO_RESPOSTA_DIRETA = 2.5
JANELA_DIAS = 90
APPID_CS2 = 730

FabricaSessao = Callable[[], AbstractContextManager[Session]]


def obter_fabrica_sessao() -> FabricaSessao:
    """A resposta adiada roda depois da requisição, então abre a própria sessão."""
    return SessionLocal


FabricaDep = Annotated[FabricaSessao, Depends(obter_fabrica_sessao)]


def _opcao(dados: dict[str, Any], nome: str) -> str:
    for opcao in dados.get("data", {}).get("options", []):
        if opcao.get("name") == nome:
            return str(opcao.get("value") or "").strip()
    return ""


def _buscar(sessao: Session, texto: str, quantos: int) -> list[ItemResumo]:
    """Os itens mais negociados que batem com o texto, com as skins na frente.

    Caixas, cápsulas e chaves do CS2 vendem muito mais que qualquer skin e tomavam as 25
    sugestões. Skin do CS2 tem " | " no nome (AK-47 | Redline, ★ Karambit | Doppler); o que não
    tem vai para o fim. Quem digita "case" continua achando as caixas, porque só elas batem.
    """
    resumo = consultas.resumo_dos_itens()
    consulta = select(resumo).where(resumo.c.ativo)
    if texto:
        consulta = consulta.where(
            or_(
                resumo.c.nome.icontains(texto, autoescape=True),
                resumo.c.market_hash_name.icontains(texto, autoescape=True),
            )
        )
    sem_ser_skin = case(
        (and_(resumo.c.appid == APPID_CS2, resumo.c.nome.not_like("%|%")), 1), else_=0
    )
    linhas = sessao.execute(
        consulta.order_by(sem_ser_skin, resumo.c.volume_7d.desc().nulls_last(), resumo.c.id).limit(
            quantos
        )
    ).all()
    return [ItemResumo.model_validate(linha) for linha in linhas]


def sugestoes(sessao: Session, texto: str) -> list[dict[str, str]]:
    # O Discord aceita até 25 sugestões, com nome de até 100 caracteres.
    return [{"name": item.nome[:100], "value": str(item.id)} for item in _buscar(sessao, texto, 25)]


def _resposta_preco(sessao: Session, dados: dict[str, Any], site_url: str) -> dict:
    locale = dados.get("locale")
    valor = _opcao(dados, "item")
    item = None
    if valor.isdigit():
        linha = consultas.buscar_item(sessao, int(valor))
        item = ItemResumo.model_validate(linha) if linha else None
    if item is None and valor:
        # Digitou o nome sem escolher uma sugestão: vale o mais negociado que bate com o texto.
        achados = _buscar(sessao, valor, 1)
        item = achados[0] if achados else None
    if item is None:
        return mensagem_erro(
            f'Não achei nenhum item com "{valor}". Escolha um das sugestões enquanto digita.',
            f'No item matches "{valor}". Pick one of the suggestions while typing.',
            locale=locale,
        )
    previsao = buscar_previsao(sessao, item.id, HorizontePrevisao.SEMANA)
    historico: list[float] = []
    if item.data_preco:
        inicio = item.data_preco - timedelta(days=JANELA_DIAS)
        historico = [
            float(p.preco) for p in consultas.historico_do_item(sessao, item.id, inicio, None)
        ]
    cambio = cliente.cotacao_dolar() if idioma_do(locale).pt else None
    return mensagem_preco(
        item, previsao, historico, locale=locale, site_url=site_url, cambio=cambio
    )


def montar_resposta(fabrica: FabricaSessao, dados: dict[str, Any]) -> dict:
    site_url = get_settings().site_url.rstrip("/")
    locale = dados.get("locale")
    try:
        with fabrica() as sessao:
            if dados["data"]["name"] == "price":
                return _resposta_preco(sessao, dados, site_url)
            ranking = listar_oportunidades(sessao, HorizontePrevisao.SEMANA, 1, 5, appid=TF2)
            return mensagem_oportunidades(ranking, locale=locale, site_url=site_url)
    except Exception:
        log.exception("falha ao montar a resposta do Discord")
        return mensagem_erro(
            "Algo deu errado do nosso lado. Tente de novo em um minuto.",
            "Something went wrong on our side. Try again in a minute.",
            locale=locale,
        )


async def completar_quando_pronta(pronta: asyncio.Future, dados: dict[str, Any]) -> None:
    mensagem = await pronta
    await run_in_threadpool(
        cliente.completar_resposta, dados["application_id"], dados["token"], mensagem
    )


@router.post("/interactions", include_in_schema=False)
async def interacoes(
    request: Request, tarefas: BackgroundTasks, fabrica: FabricaDep
) -> dict[str, Any]:
    config = get_settings()
    if not config.discord_public_key:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "bot do Discord não configurado")
    corpo = await request.body()
    assinatura = request.headers.get("X-Signature-Ed25519", "")
    carimbo = request.headers.get("X-Signature-Timestamp", "")
    if not assinatura_valida(config.discord_public_key, assinatura, carimbo, corpo):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "assinatura inválida")

    dados = json.loads(corpo)
    tipo = dados.get("type")
    locale = dados.get("locale")
    comando = dados.get("data", {}).get("name")
    site_url = config.site_url.rstrip("/")

    if tipo == PING:
        return {"type": PONG}
    if tipo == AUTOCOMPLETAR:
        texto = _opcao(dados, "item")

        def consultar() -> list[dict[str, str]]:
            with fabrica() as sessao:
                return sugestoes(sessao, texto)

        return {"type": SUGESTOES, "data": {"choices": await run_in_threadpool(consultar)}}
    if tipo == COMANDO and comando == "help":
        return {"type": MENSAGEM, "data": mensagem_ajuda(locale=locale, site_url=site_url)}
    if tipo == COMANDO and comando in ("price", "opportunities"):
        # Responder direto não depende de a API conseguir chamar o Discord depois: se essa chamada
        # falhar, a mensagem adiada fica "pensando…" para sempre.
        pronta = asyncio.ensure_future(run_in_threadpool(montar_resposta, fabrica, dados))
        try:
            mensagem = await asyncio.wait_for(asyncio.shield(pronta), PRAZO_RESPOSTA_DIRETA)
        except TimeoutError:
            tarefas.add_task(completar_quando_pronta, pronta, dados)
            return {"type": MENSAGEM_ADIADA}
        return {"type": MENSAGEM, "data": mensagem}
    return {
        "type": MENSAGEM,
        "data": mensagem_erro("Comando desconhecido.", "Unknown command.", locale=locale),
    }
