import { useQuery } from "@tanstack/react-query";

import { idiomaAtual } from "./idioma";

/**
 * Cotação do dólar em real, só para mostrar o "≈ R$" ao lado dos preços em português. Os preços do site
 * continuam em dólar, que é como a Steam entrega na conta da coleta. Sem cotação, o real só não aparece.
 */
export function useCambio() {
  return useQuery({
    queryKey: ["cambio", "USD-BRL"],
    queryFn: async () => {
      const resposta = await fetch("https://economia.awesomeapi.com.br/json/last/USD-BRL");
      if (!resposta.ok) throw new Error(`câmbio: ${resposta.status}`);
      const valor = Number((await resposta.json())?.USDBRL?.bid);
      if (!Number.isFinite(valor) || valor <= 0) throw new Error("câmbio inválido");
      return valor;
    },
    staleTime: 60 * 60_000,
    retry: 1,
  });
}

const real = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** "≈ R$ 68,40" no português; nada no inglês ou sem cotação. */
export function emReais(dolares: number | null | undefined, cotacao: number | undefined): string | null {
  if (idiomaAtual() !== "pt" || dolares == null || !cotacao) return null;
  return `≈ ${real.format(dolares * cotacao)}`;
}
