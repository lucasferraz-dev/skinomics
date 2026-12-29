// O que a página de Oportunidades lê e escreve na URL. O ranking é de um jogo por vez, porque cada
// jogo tem o seu modelo. Sem jogo na URL vale o TF2, para os links antigos (?horizonte=30) abrirem igual.

type Horizonte = 7 | 15 | 30;
export type SiglaRanking = "tf2" | "cs2";

export const JOGOS_DO_RANKING: Record<SiglaRanking, { appid: number; horizontes: Horizonte[] }> = {
  tf2: { appid: 440, horizontes: [7, 15, 30] },
  // Em 30 dias nenhum modelo do CS2 passou no teste (docs/ml-integracao.md), então não há o que mostrar.
  cs2: { appid: 730, horizontes: [7, 15] },
};

/** O horizonte pedido ou, se o jogo não o publica, o mais longo que não passa dele. */
export function horizonteDoJogo(jogo: SiglaRanking, pedido: number): Horizonte {
  const { horizontes } = JOGOS_DO_RANKING[jogo];
  if (![7, 15, 30].includes(pedido)) return 7;
  return horizontes.filter((h) => h <= pedido).at(-1) ?? 7;
}

/**
 * Verde e medalha só para alta que paga a taxa da Steam e parte de um preço recente: com previsão velha,
 * a margem é sobre um preço que já não é o de hoje.
 */
export function podeDestacar(item: { cobre_taxa: boolean; desatualizada: boolean }): boolean {
  return item.cobre_taxa && !item.desatualizada;
}

export type CenarioRanking = { jogo: SiglaRanking; horizonte: Horizonte; pagina: number };

export function lerCenario(parametros: URLSearchParams): CenarioRanking {
  const jogo: SiglaRanking = parametros.get("jogo")?.toLowerCase() === "cs2" ? "cs2" : "tf2";
  const pagina = Number(parametros.get("pagina") ?? 1);
  return {
    jogo,
    horizonte: horizonteDoJogo(jogo, Number(parametros.get("horizonte"))),
    pagina: Number.isSafeInteger(pagina) && pagina > 0 ? pagina : 1,
  };
}

/** Trocar de jogo ou de horizonte volta para a primeira página. */
export function escreverCenario(atual: CenarioRanking, mudanca: Partial<CenarioRanking>): Record<string, string> {
  const jogo = mudanca.jogo ?? atual.jogo;
  return {
    jogo,
    horizonte: String(horizonteDoJogo(jogo, mudanca.horizonte ?? atual.horizonte)),
    pagina: String(mudanca.pagina ?? 1),
  };
}
