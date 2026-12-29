import { useQuery } from "@tanstack/react-query";

import { obter } from "./cliente";
import type { components } from "./esquema";
import { JOGOS_DO_RANKING, type SiglaRanking } from "../lib/oportunidades";
import { type HorizontePrevisao, type PaginaItens, usePrevisao } from "./itens";

export type Oportunidade = components["schemas"]["Oportunidade"];
export type RankingOportunidades = components["schemas"]["RankingOportunidades"];

export function useOportunidades(horizonte: HorizontePrevisao, pagina: number, jogo: SiglaRanking = "tf2") {
  const { appid } = JOGOS_DO_RANKING[jogo];
  return useQuery({
    queryKey: ["oportunidades", jogo, horizonte, pagina],
    queryFn: async () => {
      const resposta = await obter<RankingOportunidades>("/oportunidades", { appid, horizonte, pagina, por_pagina: 20 });
      // API publicada antes do ranking por jogo: ignora o appid e responde sempre com o TF2, sem a taxa.
      if (resposta.appid !== appid) throw new Error("A API ainda não tem o ranking por jogo.");
      return resposta;
    },
  });
}

/**
 * Até quando há preço do jogo e de quando é a previsão de 7 dias mais recente. Serve para explicar o
 * ranking vazio com motivo "aguardando_previsoes": quando a coleta andou e as previsões não, a tela diz
 * de quando são as últimas, em vez de prometer que saem logo.
 */
export function useAtrasoDasPrevisoes(ligado = true, jogo: SiglaRanking = "tf2") {
  // O item mais negociado do jogo serve de amostra: é o primeiro a ter preço e previsão a cada coleta.
  const filtros = { appid: JOGOS_DO_RANKING[jogo].appid, ordenar: "volume_7d", direcao: "desc", pagina: 1, por_pagina: 1 } as const;
  const amostra = useQuery({
    queryKey: ["itens", filtros],
    queryFn: () => obter<PaginaItens>("/itens", filtros),
    enabled: ligado,
    staleTime: 5 * 60_000,
  });
  const item = amostra.data?.itens[0];
  const previsao = usePrevisao(item?.id ?? 0, 7, ligado && item != null);
  return {
    dataPreco: item?.data_preco ?? null,
    dataPrevisao: previsao.data?.disponivel ? (previsao.data.data_base ?? null) : null,
  };
}
