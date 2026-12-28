import { useQuery } from "@tanstack/react-query";

import { obter } from "./cliente";
import type { components } from "./esquema";
import { type HorizontePrevisao, type PaginaItens, usePrevisao } from "./itens";

export type Oportunidade = components["schemas"]["Oportunidade"];
export type RankingOportunidades = components["schemas"]["RankingOportunidades"];

export function useOportunidades(horizonte: HorizontePrevisao, pagina: number) {
  return useQuery({
    queryKey: ["oportunidades", horizonte, pagina],
    queryFn: () => obter<RankingOportunidades>("/oportunidades", { horizonte, pagina, por_pagina: 20 }),
  });
}

// O item do TF2 mais negociado serve de amostra: é o primeiro a ter preço e previsão a cada coleta.
const AMOSTRA = { appid: 440, ordenar: "volume_7d", direcao: "desc", pagina: 1, por_pagina: 1 } as const;

/**
 * Até quando há preço do TF2 e de quando é a previsão de 7 dias mais recente. Serve para explicar o
 * ranking vazio com motivo "aguardando_previsoes": quando a coleta andou e as previsões não, a tela diz
 * de quando são as últimas, em vez de prometer que saem logo.
 */
export function useAtrasoDasPrevisoes(ligado = true) {
  const amostra = useQuery({
    queryKey: ["itens", AMOSTRA],
    queryFn: () => obter<PaginaItens>("/itens", AMOSTRA),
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
