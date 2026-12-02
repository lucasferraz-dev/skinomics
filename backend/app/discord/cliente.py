"""Chamadas de saída do bot: completar a resposta adiada no Discord e buscar a cotação do dólar."""

import logging
import time

import httpx2 as httpx

API_DISCORD = "https://discord.com/api/v10"
log = logging.getLogger(__name__)

_cambio: tuple[float, float] | None = None  # (cotação, quando buscou)
UMA_HORA = 3600


def completar_resposta(application_id: str, token: str, mensagem: dict) -> None:
    """Troca o "pensando…" da resposta adiada pela mensagem pronta (o token vale 15 minutos)."""
    try:
        resposta = httpx.patch(
            f"{API_DISCORD}/webhooks/{application_id}/{token}/messages/@original",
            json=mensagem,
            timeout=10,
        )
        resposta.raise_for_status()
    except httpx.HTTPError as erro:
        log.warning("não deu para completar a resposta no Discord: %s", erro)


def cotacao_dolar() -> float | None:
    """USD em BRL, guardada por uma hora. Sem cotação, o bot só não mostra o real."""
    global _cambio
    if _cambio and time.monotonic() - _cambio[1] < UMA_HORA:
        return _cambio[0]
    try:
        resposta = httpx.get("https://economia.awesomeapi.com.br/json/last/USD-BRL", timeout=3)
        resposta.raise_for_status()
        valor = float(resposta.json()["USDBRL"]["bid"])
    except (httpx.HTTPError, KeyError, ValueError, TypeError):
        return _cambio[0] if _cambio else None
    _cambio = (valor, time.monotonic())
    return valor
