"""
Comandos do bot e o registro deles no Discord. Rodar uma vez (e de novo quando mudar algum comando),
dentro de backend/:

    uv run python -m app.discord.comandos

Precisa de SKINOMICS_DISCORD_APPLICATION_ID e SKINOMICS_DISCORD_BOT_TOKEN no .env. O nome padrão é
em inglês, com tradução para quem usa o Discord em português.
"""

import sys

import httpx2 as httpx

from app.core.config import get_settings
from app.discord.cliente import API_DISCORD, CABECALHOS

OPCAO_TEXTO = 3
# Servidores (0) e instalado na conta (1); servidor, DM com o bot e qualquer conversa (0, 1, 2).
ONDE = {"integration_types": [0, 1], "contexts": [0, 1, 2]}

COMANDOS = [
    {
        "name": "price",
        "name_localizations": {"pt-BR": "preco"},
        "description": "Price, 7-day forecast and whether to buy now or wait",
        "description_localizations": {
            "pt-BR": "Preço, previsão de 7 dias e se vale comprar agora ou esperar"
        },
        "options": [
            {
                "type": OPCAO_TEXTO,
                "name": "item",
                "description": "Item name, e.g. AK-47 Redline",
                "description_localizations": {"pt-BR": "Nome do item, ex.: AK-47 Redline"},
                "required": True,
                "autocomplete": True,
            }
        ],
        **ONDE,
    },
    {
        "name": "opportunities",
        "name_localizations": {"pt-BR": "oportunidades"},
        "description": "Best forecast margins for the next 7 days",
        "description_localizations": {
            "pt-BR": "As melhores margens previstas para os próximos 7 dias"
        },
        **ONDE,
    },
    {
        "name": "help",
        "name_localizations": {"pt-BR": "ajuda"},
        "description": "What the Skinomics bot does",
        "description_localizations": {"pt-BR": "O que o bot do Skinomics faz"},
        **ONDE,
    },
]


def registrar() -> int:
    config = get_settings()
    if not config.discord_application_id or not config.discord_bot_token:
        print("Faltam SKINOMICS_DISCORD_APPLICATION_ID e SKINOMICS_DISCORD_BOT_TOKEN no .env.")
        return 1
    resposta = httpx.put(
        f"{API_DISCORD}/applications/{config.discord_application_id}/commands",
        headers={"Authorization": f"Bot {config.discord_bot_token}", **CABECALHOS},
        json=COMANDOS,
        timeout=15,
    )
    if resposta.status_code >= 400:
        print(f"O Discord recusou ({resposta.status_code}): {resposta.text}")
        return 1
    nomes = ", ".join(f"/{c['name']}" for c in resposta.json())
    print(f"Comandos registrados: {nomes}")
    base = (
        "https://discord.com/oauth2/authorize"
        f"?client_id={config.discord_application_id}&scope=applications.commands"
    )
    # Sem integration_type o Discord só oferece instalar num servidor.
    print(f"Instalar na conta (usar em qualquer conversa): {base}&integration_type=1")
    print(f"Instalar num servidor: {base}&integration_type=0")
    return 0


if __name__ == "__main__":
    sys.exit(registrar())
