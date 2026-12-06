// Cor que o jogo dá a cada item. No CS2 vem da API (raridade da skin, tirada do CSGO-API); no TF2
// sai da qualidade, que fica no começo do nome de mercado ("Strange", "Unusual"...).

const TF2_UNIQUE = "#ffd700";

const QUALIDADES_TF2: [prefixo: string, cor: string][] = [
  ["Unusual ", "#8650ac"],
  ["Strange Unusual ", "#8650ac"],
  ["Collector's ", "#aa0000"],
  ["Haunted ", "#38f3ab"],
  ["Genuine ", "#4d7455"],
  ["Vintage ", "#476291"],
  ["Strange ", "#cf6a32"],
  ["Decorated ", "#fafafa"],
  ["Self-Made ", "#70b04a"],
  ["Community ", "#70b04a"],
];

// Sem cor conhecida (item de CS2 que o CSGO-API não tem): o cinza das caixas do jogo.
const NEUTRA = "#b0c3d9";

export function corDaRaridade(item: { appid: number; nome: string; raridade?: string | null }): string {
  if (item.raridade) return item.raridade;
  if (item.appid !== 440) return NEUTRA;
  // "Strange Part: ..." é uma ferramenta de qualidade Unique, apesar do nome.
  if (item.nome.startsWith("Strange Part")) return TF2_UNIQUE;
  return QUALIDADES_TF2.find(([prefixo]) => item.nome.startsWith(prefixo))?.[1] ?? TF2_UNIQUE;
}
