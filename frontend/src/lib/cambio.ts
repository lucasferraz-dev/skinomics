import { useQuery } from "@tanstack/react-query";

import { diasAntes } from "./formato";
import { idiomaAtual, localeAtual } from "./idioma";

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

/**
 * Cotação para converter uma compra em real: a do dia dela, ou a de hoje quando não há data. Fim de semana
 * e feriado não têm cotação, por isso pede a semana até o dia e fica com a mais recente.
 */
export function useCambioDoDia(dia: string | null, habilitado: boolean) {
  const hoje = useCambio();
  const doDia = useQuery({
    queryKey: ["cambio", "USD-BRL", dia],
    queryFn: async () => {
      const compacto = (data: string) => data.replaceAll("-", "");
      const resposta = await fetch(
        `https://economia.awesomeapi.com.br/json/daily/USD-BRL/8?start_date=${compacto(diasAntes(dia!, 7))}&end_date=${compacto(dia!)}`,
      );
      if (!resposta.ok) throw new Error(`câmbio: ${resposta.status}`);
      const valor = Number((await resposta.json())?.[0]?.bid);
      if (!Number.isFinite(valor) || valor <= 0) throw new Error("câmbio inválido");
      return valor;
    },
    enabled: habilitado && dia !== null,
    staleTime: Infinity,
    retry: 1,
  });
  return dia === null ? hoje : doDia;
}

const real = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const formatarReais = (valor: number) => real.format(valor);

/** Um valor na moeda em que foi digitado, com até quatro casas: "R$ 1.500,00", "US$ 0,255". */
export function formatarDigitado(valor: number, moeda: "BRL" | "USD"): string {
  return new Intl.NumberFormat(localeAtual(), { style: "currency", currency: moeda, maximumFractionDigits: 4 }).format(valor);
}

/** "≈ R$ 68,40" no português; nada no inglês ou sem cotação. */
export function emReais(dolares: number | null | undefined, cotacao: number | undefined): string | null {
  if (idiomaAtual() !== "pt" || dolares == null || !cotacao) return null;
  return `≈ ${real.format(dolares * cotacao)}`;
}
