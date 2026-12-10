import { useQuery } from "@tanstack/react-query";

import { obter } from "./cliente";
import type { components } from "./esquema";
import type { HorizontePrevisao, PontoHistorico } from "./itens";

export type Placar = components["schemas"]["Placar"];
export type PrevisaoConferida = components["schemas"]["PrevisaoConferida"];

/** Previsões já vencidas, comparadas com o preço real. `appid` vazio junta os dois jogos. */
export function usePlacar(horizonte: HorizontePrevisao, appid?: number) {
  return useQuery({
    queryKey: ["placar", horizonte, appid ?? "todos"],
    queryFn: () => obter<Placar>("/placar", { horizonte, appid, quantas: 60 }),
    staleTime: 10 * 60_000,
    // Trocar de aba mantém o placar anterior na tela até o novo chegar, sem a página pular.
    placeholderData: (anterior) => anterior,
  });
}

/** O preço em volta de uma previsão conferida: algumas semanas antes do dia dela até uns dias depois do alvo. */
export function useHistoricoConferido(conferida: PrevisaoConferida | undefined) {
  const inicio = conferida ? deslocar(conferida.data_base, -14) : undefined;
  const fim = conferida ? deslocar(conferida.data_alvo, 7) : undefined;
  return useQuery({
    queryKey: ["historico", conferida?.item_id, inicio, fim],
    queryFn: () => obter<PontoHistorico[]>(`/itens/${conferida!.item_id}/historico`, { inicio, fim }),
    enabled: conferida !== undefined,
    staleTime: 5 * 60_000,
    placeholderData: (anterior) => anterior,
  });
}

function deslocar(iso: string, dias: number): string {
  const data = new Date(`${iso}T00:00:00Z`);
  data.setUTCDate(data.getUTCDate() + dias);
  return data.toISOString().slice(0, 10);
}
