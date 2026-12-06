"""Chamadas de saída do bot: completar a resposta adiada no Discord e buscar a cotação do dólar."""

import logging
import threading
import time
from collections.abc import Callable

import httpx2 as httpx

API_DISCORD = "https://discord.com/api/v10"
# A API do Discord exige este formato de User-Agent; sem ele, chamadas vindas de IP de nuvem (o do
# Render) podem ser barradas antes de chegar ao bot.
CABECALHOS = {"User-Agent": "DiscordBot (https://skinomics.ferrazdeveloper.com, 1.0)"}
log = logging.getLogger(__name__)

_cambio: tuple[float, float] | None = None  # (cotação, quando buscou)
UMA_HORA = 3600
_atualizando = threading.Lock()


def completar_resposta(
    application_id: str,
    token: str,
    mensagem: dict,
    tentativas: int = 3,
    esperar: Callable[[float], None] = time.sleep,
) -> None:
    """Troca o "pensando…" da resposta adiada pela mensagem pronta (o token vale 15 minutos).

    O Discord às vezes devolve 429 para IPs compartilhados de nuvem (o do Render): espera o que ele
    pedir, até 5 s, e tenta de novo. Se não der para editar, manda a resposta como mensagem nova
    na conversa, para a pessoa não ficar sem ela.
    """
    webhook = f"{API_DISCORD}/webhooks/{application_id}/{token}"
    if not _editar_original(webhook, mensagem, tentativas, esperar):
        _mensagem_nova(webhook, mensagem)


def _editar_original(
    webhook: str, mensagem: dict, tentativas: int, esperar: Callable[[float], None]
) -> bool:
    url = f"{webhook}/messages/@original"
    for tentativa in range(1, tentativas + 1):
        try:
            resposta = httpx.patch(url, json=mensagem, timeout=10, headers=CABECALHOS)
        except httpx.HTTPError as erro:
            log.warning(
                "Discord fora do ar ao completar a resposta (%d/%d): %s",
                tentativa,
                tentativas,
                erro,
            )
            esperar(1.0)
            continue
        if resposta.is_success:
            return True
        log.warning(
            "Discord recusou completar a resposta (%d/%d): HTTP %d %s",
            tentativa,
            tentativas,
            resposta.status_code,
            resposta.text[:300],
        )
        if resposta.status_code != 429 and resposta.status_code < 500:
            return False
        esperar(min(_segundos(resposta.headers.get("Retry-After")), 5.0))
    return False


def _mensagem_nova(webhook: str, mensagem: dict) -> None:
    try:
        resposta = httpx.post(webhook, json=mensagem, timeout=10, headers=CABECALHOS)
    except httpx.HTTPError as erro:
        log.warning("Discord fora do ar ao mandar a resposta como mensagem nova: %s", erro)
        return
    if not resposta.is_success:
        log.warning(
            "Discord recusou a resposta como mensagem nova: HTTP %d %s",
            resposta.status_code,
            resposta.text[:300],
        )


def _segundos(valor: str | None) -> float:
    try:
        return max(float(valor or 1), 0.0)
    except ValueError:
        return 1.0


def cotacao_dolar() -> float | None:
    """USD em BRL, guardada por uma hora. Sem cotação, o bot só não mostra o real.

    Com uma cotação guardada, devolve ela na hora e, se passou de uma hora, atualiza em segundo
    plano: o /preco tem 3 s para responder e não pode esperar a fonte. Só a primeira busca espera,
    até 1 s.
    """
    if _cambio is None:
        return _buscar_cotacao(timeout=1)
    if time.monotonic() - _cambio[1] >= UMA_HORA and _atualizando.acquire(blocking=False):

        def atualizar() -> None:
            try:
                _buscar_cotacao(timeout=5)
            finally:
                _atualizando.release()

        threading.Thread(target=atualizar, daemon=True).start()
    return _cambio[0]


def _buscar_cotacao(timeout: float) -> float | None:
    global _cambio
    try:
        resposta = httpx.get(
            "https://economia.awesomeapi.com.br/json/last/USD-BRL", timeout=timeout
        )
        resposta.raise_for_status()
        valor = float(resposta.json()["USDBRL"]["bid"])
    except (httpx.HTTPError, KeyError, ValueError, TypeError):
        return _cambio[0] if _cambio else None
    _cambio = (valor, time.monotonic())
    return valor
