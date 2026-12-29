/**
 * As taxas do Mercado da Steam, em centavos: a mesma conta de backend/app/servicos/taxa_steam.py. São 5%
 * da Steam e 10% do jogo sobre o que o vendedor recebe, cada uma arredondada para baixo e nunca menor que
 * 1 centavo: num item de centavos pesam bem mais que 15%.
 */
function precoParaReceber(recebe: number): number {
  return recebe + Math.max(Math.floor(recebe * 5 / 100), 1) + Math.max(Math.floor(recebe * 10 / 100), 1);
}

/** O menor preço de venda, em dólar, que devolve `pago` depois das taxas. Zero quando não custou nada. */
export function precoDeEquilibrio(pago: number): number {
  // O toFixed tira o resto do ponto flutuante: 0,07 * 100 dá 7,000000000000001 e viraria 8 centavos.
  const recebe = Math.ceil(Number((pago * 100).toFixed(4)));
  return recebe <= 0 ? 0 : precoParaReceber(recebe) / 100;
}
