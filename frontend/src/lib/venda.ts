// Mesmo corte do back-end (SEM_VENDA_DIAS): passado disso, o "preço atual" é só o último
// preço repetido dia a dia, sem ninguém comprando.
export const SEM_VENDA_DIAS = 30;

type ComDatas = { data_preco: string | null; data_ultima_venda?: string | null };

const DIA_MS = 86_400_000;

/** Item com série de preços, mas sem venda de verdade nos últimos SEM_VENDA_DIAS. */
export function semVendaRecente(item: ComDatas): boolean {
  if (!item.data_preco) return false;
  if (!item.data_ultima_venda) return true;
  const dias = (Date.parse(item.data_preco) - Date.parse(item.data_ultima_venda)) / DIA_MS;
  return dias > SEM_VENDA_DIAS;
}
