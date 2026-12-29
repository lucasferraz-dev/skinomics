"""
Mensagens do bot, montadas a partir dos mesmos dados da API. Sem acesso a banco nem rede:
recebem tudo pronto, para dar para testar sem o Discord.

O idioma vem do `locale` de quem usou o comando: português para pt-BR, inglês para o resto.
"""

import random
from dataclasses import dataclass

from app.schemas.item import ItemResumo
from app.schemas.oportunidade import RankingOportunidades
from app.schemas.previsao import PrevisaoItem
from app.servicos.decisao import TAXA_STEAM, Decisao, decidir

COR_DESTAQUE = 0xC6F36B
COR_QUEDA = 0xF2876B
COR_NEUTRA = 0x8B928C
COR_APAGADA = 0x5C635D

# Flag 64: só quem usou o comando vê (para erros e avisos, que não interessam ao canal).
SO_PARA_QUEM_PEDIU = 64


@dataclass(frozen=True)
class Idioma:
    pt: bool

    def t(self, pt: str, en: str) -> str:
        return pt if self.pt else en

    def preco(self, valor: float) -> str:
        texto = f"{valor:,.3f}" if valor < 1 else f"{valor:,.2f}"
        if self.pt:
            texto = texto.replace(",", "_").replace(".", ",").replace("_", ".")
        return f"US$ {texto}"

    def reais(self, valor: float) -> str:
        texto = f"{valor:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")
        return f"R$ {texto}"

    def variacao(self, fracao: float) -> str:
        texto = f"{fracao * 100:+.1f}%"
        return texto.replace(".", ",") if self.pt else texto

    def porcento(self, fracao: float) -> str:
        return f"{round(fracao * 100)}%"


def idioma_do(locale: str | None) -> Idioma:
    return Idioma(pt=(locale or "").lower().startswith("pt"))


VEREDITO = {
    "comprar": (("Bom momento para comprar", "Good time to buy"), COR_DESTAQUE),
    "esperar": (("Melhor esperar", "Better to wait"), COR_QUEDA),
    "sem_pressa": (("Sem pressa", "No rush"), COR_NEUTRA),
    "sem_leitura": (("Sem resposta segura", "No reliable answer"), COR_APAGADA),
}

SEM_LEITURA = {
    "sem_previsao": (
        "Ainda não há previsão de 7 dias com faixa para este item.",
        "There's no 7-day forecast with a range for this item yet.",
    ),
    "pouco_historico": (
        "O item tem pouco histórico para comparar com os últimos 90 dias.",
        "The item has too little history to compare with the last 90 days.",
    ),
    "piso": (
        "Está no menor preço do mercado: não cai, mas também não dá lucro depois da taxa.",
        "It's at the market's lowest price: it can't fall, but it won't profit after the fee.",
    ),
    "pouco_volume": (
        "Vende pouco: o preço de item pouco negociado engana.",
        "It sells little: a thinly traded price is misleading.",
    ),
    "incerteza_alta": (
        "A previsão está incerta demais para uma resposta.",
        "The forecast is too uncertain for an answer.",
    ),
}

# Muninn, o corvo, fala alto e exagera; Glaux, a coruja, fala pouco e certo. Os mesmos do site.
FALAS = {
    "comprar": [
        (
            "🐦‍⬛ Muninn",
            "Compra! Compra! Tá barato! Eu vi primeiro!",
            "Buy! Buy! It's cheap! I saw it first!",
        ),
        (
            "🦉 Glaux",
            "Barato no histórico. Ainda assim, compre o que você quer usar.",
            "Cheap by its history. Still, buy what you'd use.",
        ),
    ],
    "esperar": [
        (
            "🐦‍⬛ Muninn",
            "Segura! Segura a carteira! Eu seguro a minha! Não tenho carteira!",
            "Hold it! Hold your wallet! I'm holding mine! I don't have one!",
        ),
        ("🦉 Glaux", "Paciência custa menos que a pressa.", "Patience costs less than hurry."),
    ],
    "sem_pressa": [
        (
            "🐦‍⬛ Muninn",
            "Nem sobe nem desce! Que tédio! Me acorda quando mexer!",
            "Not up, not down! Boring! Wake me when it moves!",
        ),
        (
            "🦉 Glaux",
            "Preço comum. Decida pelo item, não pelo gráfico.",
            "Ordinary price. Decide by the item, not the chart.",
        ),
    ],
    "sem_leitura": [
        (
            "🐦‍⬛ Muninn",
            "Não sei! Pela primeira vez eu não sei! Que vergonha!",
            "I don't know! For once I don't know! How embarrassing!",
        ),
        ("🦉 Glaux", "Sem dado bom, sem palpite.", "No good data, no guess."),
    ],
}


def _explicacao(decisao: Decisao, i: Idioma) -> str:
    if decisao.veredito == "sem_leitura":
        return i.t(*SEM_LEITURA[decisao.motivo or "sem_previsao"])
    barato = (decisao.mais_barato_que or 0) >= 0.7
    caro = (decisao.mais_barato_que or 1) <= 0.3
    if barato:
        preco = i.t(
            "Está barato perto dos últimos 90 dias", "It's cheap compared to the last 90 days"
        )
    elif caro:
        preco = i.t(
            "Está caro perto dos últimos 90 dias", "It's expensive compared to the last 90 days"
        )
    else:
        preco = i.t(
            "Está num preço comum para os últimos 90 dias",
            "It's at a typical price for the last 90 days",
        )
    if (decisao.chance_subir or 0) >= 0.5:
        rumo = i.t(
            "e o modelo vê mais chance de subir do que de cair.",
            "and the model sees more chance of rising than falling.",
        )
    else:
        rumo = i.t("e o modelo não vê alta pela frente.", "and the model doesn't see a rise ahead.")
    revenda = ""
    if (decisao.chance_lucro or 0) < 0.1:
        revenda = i.t(
            " Para usar ou guardar, vale a leitura; para revender em uma semana,"
            " a taxa da Steam come o ganho.",
            " To use or hold, the reading stands; to resell within a week,"
            " the Steam fee eats the gain.",
        )
    return f"{preco} {rumo}{revenda}"


def mensagem_preco(
    item: ItemResumo,
    previsao: PrevisaoItem,
    historico_90d: list[float],
    *,
    locale: str | None,
    site_url: str,
    cambio: float | None = None,
    sorteio: random.Random | None = None,
) -> dict:
    i = idioma_do(locale)
    decisao = decidir(
        item.preco_atual,
        historico_90d,
        preco_base=previsao.preco_base if previsao.disponivel else None,
        preco_previsto=previsao.preco_previsto,
        inferior=previsao.intervalo_inferior,
        superior=previsao.intervalo_superior,
        nivel_confianca=previsao.nivel_confianca,
        cobertura_teste=previsao.cobertura_teste,
        volume_7d=item.volume_7d,
    )
    (titulo_pt, titulo_en), cor = VEREDITO[decisao.veredito]
    autor, fala_pt, fala_en = (sorteio or random).choice(FALAS[decisao.veredito])

    campos = []
    if item.preco_atual is not None:
        valor = i.preco(item.preco_atual)
        if i.pt and cambio:
            valor += f"\n≈ {i.reais(item.preco_atual * cambio)}"
        campos.append({"name": i.t("Preço", "Price"), "value": valor, "inline": True})
    if item.variacao_7d is not None:
        campos.append(
            {
                "name": i.t("Últimos 7 dias", "Last 7 days"),
                "value": i.variacao(item.variacao_7d),
                "inline": True,
            }
        )
    if (
        previsao.disponivel
        and previsao.intervalo_inferior is not None
        and previsao.intervalo_superior is not None
    ):
        de, ate = previsao.intervalo_inferior, previsao.intervalo_superior
        faixa = f"{i.preco(de)} {i.t('a', 'to')} {i.preco(ate)}"
        campos.append(
            {"name": i.t("Faixa em 7 dias", "7-day range"), "value": faixa, "inline": True}
        )
    if decisao.mais_barato_que is not None:
        campos.append(
            {
                "name": i.t("Contra os últimos 90 dias", "Against the last 90 days"),
                "value": i.t(
                    f"mais barato que {i.porcento(decisao.mais_barato_que)} dos dias",
                    f"cheaper than {i.porcento(decisao.mais_barato_que)} of days",
                ),
                "inline": True,
            }
        )
    if decisao.chance_subir is not None:
        campos.append(
            {
                "name": i.t("Chance de subir", "Chance of rising"),
                "value": i.porcento(decisao.chance_subir),
                "inline": True,
            }
        )
    if decisao.chance_lucro is not None and previsao.preco_base is not None:
        alvo = i.preco(previsao.preco_base * (1 + TAXA_STEAM))
        campos.append(
            {
                "name": i.t("Chance de lucro revendendo", "Chance of profit reselling"),
                "value": i.t(
                    f"{i.porcento(decisao.chance_lucro)} (precisa passar de {alvo})",
                    f"{i.porcento(decisao.chance_lucro)} (needs to beat {alvo})",
                ),
                "inline": True,
            }
        )

    embed = {
        "title": item.nome,
        "url": f"{site_url}/itens/{item.id}",
        "color": cor,
        "description": (
            f"**{i.t(titulo_pt, titulo_en)}**\n{_explicacao(decisao, i)}\n\n"
            f"> {autor}: *{i.t(fala_pt, fala_en)}*"
        ),
        "fields": campos,
        "footer": {
            "text": i.t(
                "Skinomics. Estimativa do modelo, não recomendação de investimento.",
                "Skinomics. Model estimate, not investment advice.",
            )
        },
    }
    if item.icon_url:
        embed["thumbnail"] = {"url": f"{item.icon_url}/128fx128f"}
    return {"embeds": [embed]}


def mensagem_oportunidades(
    ranking: RankingOportunidades, *, locale: str | None, site_url: str
) -> dict:
    i = idioma_do(locale)
    if not ranking.itens:
        return {
            "content": i.t(
                "Nenhuma oportunidade com margem positiva agora.",
                "No opportunities with a positive margin right now.",
            )
        }
    risco = {
        "baixo": ("baixo", "low"),
        "moderado": ("moderado", "moderate"),
        "alto": ("alto", "high"),
    }
    linhas = []
    for o in ranking.itens:
        nivel = risco[o.risco]
        linhas.append(
            f"**{o.posicao}. [{o.nome}]({site_url}/itens/{o.item_id})**\n"
            f"{i.preco(o.preco_atual)} → {i.preco(o.preco_previsto)} "
            f"({i.variacao(o.margem_estimada)}; "
            f"{i.variacao(o.margem_apos_taxa)} {i.t('após a taxa', 'after fee')}), "
            f"{i.t('risco', 'risk')} {i.t(*nivel)}"
        )
    return {
        "embeds": [
            {
                "title": i.t("Oportunidades de TF2 em 7 dias", "7-day TF2 opportunities"),
                "url": f"{site_url}/oportunidades",
                "color": COR_DESTAQUE,
                "description": "\n\n".join(linhas),
                "footer": {
                    "text": i.t(
                        "Em ordem de margem após a taxa da Steam. Estimativa, não recomendação.",
                        "Ranked by margin after the Steam fee. Estimate, not advice.",
                    )
                },
            }
        ]
    }


def mensagem_ajuda(*, locale: str | None, site_url: str) -> dict:
    i = idioma_do(locale)
    texto = i.t(
        "**/preco** `item`: preço, faixa da previsão de 7 dias e a resposta para "
        '"compro agora ou espero?".\n'
        "**/oportunidades**: as melhores margens previstas para 7 dias.\n\n"
        f"Tudo isso com gráfico e histórico em {site_url}",
        '**/price** `item`: price, 7-day forecast range and the answer to "buy now or wait?".\n'
        "**/opportunities**: the best forecast margins for 7 days.\n\n"
        f"Charts and history at {site_url}",
    )
    return {"content": texto, "flags": SO_PARA_QUEM_PEDIU}


def mensagem_erro(texto_pt: str, texto_en: str, *, locale: str | None) -> dict:
    return {"content": idioma_do(locale).t(texto_pt, texto_en), "flags": SO_PARA_QUEM_PEDIU}
