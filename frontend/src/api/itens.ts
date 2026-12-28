import { keepPreviousData, useQueries, useQuery } from "@tanstack/react-query";

import { obter } from "./cliente";
import type { components, paths } from "./esquema";

// Os tipos vêm do contrato da API (src/api/esquema.d.ts, gerado por `npm run api:tipos`):
// se o back-end mudar um campo, o TypeScript acusa aqui no front.
export type ItemResumo = components["schemas"]["ItemResumo"];
export type PaginaItens = components["schemas"]["PaginaItens"];
export type PontoHistorico = components["schemas"]["PontoHistorico"];
export type PrevisaoItem = components["schemas"]["PrevisaoItem"];
export type HorizontePrevisao = components["schemas"]["HorizontePrevisao"];
export type FiltrosItens = NonNullable<paths["/itens"]["get"]["parameters"]["query"]>;

export function useItens(filtros: FiltrosItens) {
  return useQuery({
    queryKey: ["itens", filtros],
    queryFn: () => obter<PaginaItens>("/itens", filtros),
    // Ao trocar de página ou filtro, a tabela antiga fica na tela até a nova chegar.
    placeholderData: keepPreviousData,
  });
}

// A API devolve no máximo 100 itens por pedido.
const POR_PEDIDO = 100;

/**
 * O catálogo inteiro que passa nos filtros, juntando as páginas da API. A primeira diz o total; as outras
 * vêm em paralelo. Os componentes que pedem o mesmo catálogo dividem o cache (mesmas chaves).
 */
export function useCatalogo(filtros: Omit<FiltrosItens, "pagina" | "por_pagina"> = {}, ligado = true) {
  const pedidoInicial = { ...filtros, pagina: 1, por_pagina: POR_PEDIDO };
  const primeira = useQuery({
    queryKey: ["itens", pedidoInicial],
    queryFn: () => obter<PaginaItens>("/itens", pedidoInicial),
    placeholderData: keepPreviousData,
    enabled: ligado,
  });
  const paginas = primeira.data ? Math.ceil(primeira.data.total / POR_PEDIDO) : 1;
  const resto = useQueries({
    queries: Array.from({ length: Math.max(paginas - 1, 0) }, (_, i) => {
      const pedido = { ...filtros, pagina: i + 2, por_pagina: POR_PEDIDO };
      return {
        queryKey: ["itens", pedido],
        queryFn: () => obter<PaginaItens>("/itens", pedido),
        placeholderData: keepPreviousData,
      };
    }),
  });
  const completo = primeira.data && resto.every((r) => r.data);
  return {
    data: completo
      ? { itens: [primeira.data!, ...resto.map((r) => r.data!)].flatMap((p) => p.itens), total: primeira.data!.total }
      : undefined,
    isPending: primeira.isPending || resto.some((r) => r.isPending),
    isError: primeira.isError || resto.some((r) => r.isError),
    isPlaceholderData: primeira.isPlaceholderData || resto.some((r) => r.isPlaceholderData),
  };
}

export function useItem(id: number, habilitado = true) {
  return useQuery({
    queryKey: ["item", id],
    queryFn: () => obter<ItemResumo>(`/itens/${id}`),
    enabled: habilitado,
  });
}

export function usePrevisao(id: number, horizonte: HorizontePrevisao = 7, habilitado = true) {
  return useQuery({
    queryKey: ["previsao", id, horizonte],
    queryFn: () => obter<PrevisaoItem>(`/itens/${id}/previsao`, { horizonte }),
    enabled: habilitado,
    staleTime: 5 * 60_000,
  });
}

/** As previsões de vários itens, com as mesmas chaves de `usePrevisao` (os cards e a página dividem o cache). */
export function usePrevisoes(ids: number[], horizonte: HorizontePrevisao = 7) {
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: ["previsao", id, horizonte],
      queryFn: () => obter<PrevisaoItem>(`/itens/${id}/previsao`, { horizonte }),
      staleTime: 5 * 60_000,
    })),
  });
}

export function useHistorico(id: number, inicio: string | undefined, habilitado = true) {
  return useQuery({
    queryKey: ["historico", id, inicio],
    queryFn: () => obter<PontoHistorico[]>(`/itens/${id}/historico`, { inicio }),
    enabled: habilitado,
    // O histórico só muda uma vez por dia, com a coleta.
    staleTime: 5 * 60_000,
  });
}
