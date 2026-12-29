import type { Movimento } from "../api/movimentos";

export type FiltroMovimentos = { jogo?: number; tipo?: Movimento["tipo"] };

export function filtrar<M extends { appid: number; tipo: Movimento["tipo"] }>(lista: M[], { jogo, tipo }: FiltroMovimentos): M[] {
  return lista.filter((m) => (jogo === undefined || m.appid === jogo) && (tipo === undefined || m.tipo === tipo));
}

export const MAXIMO_EM_MASSA = 10;

/**
 * Num dia em que muitos itens do jogo saíram do normal (`em_massa`), a lista fica só com os primeiros de
 * cada jogo e tipo. A API já manda do mais fora do comum para o menos.
 */
export function cortarEmMassa<M extends { appid: number; tipo: Movimento["tipo"]; em_massa: boolean }>(lista: M[], maximo = MAXIMO_EM_MASSA): M[] {
  const vistos = new Map<string, number>();
  return lista.filter((m) => {
    if (!m.em_massa) return true;
    const chave = `${m.appid}-${m.tipo}`;
    const n = (vistos.get(chave) ?? 0) + 1;
    vistos.set(chave, n);
    return n <= maximo;
  });
}

/** O aviso da página do item: só vale se o movimento é do mesmo dia do preço que a página mostra. */
export function movimentosDoItem<M extends { item_id: number; data: string }>(lista: M[] | undefined, id: number, dataPreco: string | null): M[] {
  return (lista ?? []).filter((m) => m.item_id === id && m.data === dataPreco);
}

/** Fração em porcentagem inteira, sem sinal: 0.384 → "38%". Abaixo de meio por cento seria "0%", que parece erro. */
export function porcentoSemSinal(fracao: number): string {
  const valor = Math.round(Math.abs(fracao) * 100);
  return valor === 0 ? "1%" : `${valor}%`;
}

/** Quantas vezes o dia típico, com uma casa só até 10: 3.14 → 3.1, 84.9 → 85. */
export function vezesOTipico({ antes, depois }: { antes: number; depois: number }): number {
  const vezes = depois / antes;
  return vezes < 10 ? Math.round(vezes * 10) / 10 : Math.round(vezes);
}
