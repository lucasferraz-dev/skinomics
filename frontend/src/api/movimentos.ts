import { useQuery } from "@tanstack/react-query";

import { obter } from "./cliente";
import type { components } from "./esquema";

export type Movimentos = components["schemas"]["Movimentos"];
export type Movimento = components["schemas"]["MovimentoItem"];
export type MovimentoEmMassa = components["schemas"]["MovimentoEmMassa"];

/**
 * A lista inteira num pedido só: é curta, então a página filtra aqui mesmo e a página do item acha o
 * aviso dela no mesmo cache.
 */
export function useMovimentos() {
  return useQuery({
    queryKey: ["movimentos"],
    queryFn: () => obter<Movimentos>("/movimentos"),
    staleTime: 10 * 60_000,
  });
}
