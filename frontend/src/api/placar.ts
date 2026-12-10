import { useQuery } from "@tanstack/react-query";

import { obter } from "./cliente";
import type { components } from "./esquema";
import type { HorizontePrevisao } from "./itens";

export type Placar = components["schemas"]["Placar"];
export type PrevisaoConferida = components["schemas"]["PrevisaoConferida"];

/** Previsões já vencidas, comparadas com o preço real. `appid` vazio junta os dois jogos. */
export function usePlacar(horizonte: HorizontePrevisao, appid?: number) {
  return useQuery({
    queryKey: ["placar", horizonte, appid ?? "todos"],
    queryFn: () => obter<Placar>("/placar", { horizonte, appid, quantas: 60 }),
    staleTime: 10 * 60_000,
  });
}
