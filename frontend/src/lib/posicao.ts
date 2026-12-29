/**
 * Leitura de uma compra em "Meus itens". São duas respostas separadas:
 *
 * 1. Para onde a previsão de 7 dias aponta: queda, alta ou sem direção clara. Só há direção quando a
 *    faixa de 80% inteira fica do mesmo lado do preço, e longe dele mais que a folga mínima. O que a
 *    pessoa pagou não entra aqui: uma compra no prejuízo também mostra a direção.
 * 2. O que isso quer dizer para esta compra: se vender hoje cobre o que foi pago e quanto da faixa
 *    alcança o preço que empata.
 *
 * As travas de previsão velha, item no piso, pouca venda e faixa larga são as do medidor da página do
 * item (sinal.ts).
 */
import type { Idioma } from "./idioma";
import { MARGEM_NEUTRA, type MotivoSemSinal, sinalDoModelo } from "./sinal.ts";

export type Direcao = "queda" | "alta" | "sem_direcao";
export type MotivoSemDirecao = MotivoSemSinal | "sem_preco" | "sem_venda" | "perto_do_preco";

export type LeituraPosicao = {
  direcao: Direcao;
  motivo?: MotivoSemDirecao;
  /** Vender hoje, depois das taxas, devolve o que foi pago. Nulo sem preço de hoje. */
  cobreHoje: boolean | null;
  /** Quanto da faixa alcança o preço que empata. Nulo quando a faixa não serve para isso. */
  faixaCobre: "toda" | "parte" | "nada" | null;
};

type PosicaoParaLeitura = {
  situacao_preco: "ok" | "sem_venda" | "sem_preco";
  preco_equilibrio: number;
  resultado: number | null;
  item: { preco_atual: number | null; data_preco: string | null; volume_7d: number | null };
  previsao: {
    disponivel: boolean;
    data_base?: string | null;
    preco_base?: number | null;
    preco_previsto?: number | null;
    intervalo_inferior?: number | null;
    intervalo_superior?: number | null;
    incerteza_elevada?: boolean;
    desatualizada?: boolean;
  };
};

const CENTAVO = 0.01;

/** Distância mínima do preço para contar como movimento: mais de 1% e mais de um centavo. */
function passouDaFolga(distancia: number, preco: number): boolean {
  return distancia > Math.max(preco * MARGEM_NEUTRA, CENTAVO) + 1e-9;
}

export function lerPosicao({ situacao_preco, preco_equilibrio, resultado, item, previsao }: PosicaoParaLeitura): LeituraPosicao {
  const preco = item.preco_atual;
  if (situacao_preco !== "ok" || preco === null) {
    return { direcao: "sem_direcao", motivo: situacao_preco === "sem_venda" ? "sem_venda" : "sem_preco", cobreHoje: null, faixaCobre: null };
  }
  const cobreHoje = resultado === null ? null : resultado >= 0;
  const sem = (motivo: MotivoSemDirecao): LeituraPosicao => ({ direcao: "sem_direcao", motivo, cobreHoje, faixaCobre: null });

  const sinal = sinalDoModelo(previsao, item.volume_7d, item.data_preco);
  if (sinal.tipo === "sem") return sem(sinal.motivo);
  if (previsao.incerteza_elevada) return sem("incerteza_alta");

  const inferior = previsao.intervalo_inferior!;
  const superior = previsao.intervalo_superior!;
  const faixaCobre = inferior >= preco_equilibrio ? "toda" : superior >= preco_equilibrio ? "parte" : "nada";
  // O preço de hoje pode ser de um dia depois do preço-base: a faixa precisa ficar do mesmo lado dos dois.
  const precos = [preco, previsao.preco_base!];
  if (precos.every((p) => passouDaFolga(p - superior, p))) return { direcao: "queda", cobreHoje, faixaCobre };
  if (precos.every((p) => passouDaFolga(inferior - p, p))) return { direcao: "alta", cobreHoje, faixaCobre };
  return { direcao: "sem_direcao", motivo: "perto_do_preco", cobreHoje, faixaCobre };
}

/**
 * Lê um valor digitado, no costume do idioma: em português "1.500" é mil e quinhentos; em inglês, um e
 * meio. O que pode ser lido de dois jeitos, ou está malformado, volta nulo: adivinhar aqui erraria o
 * valor pago em mil vezes.
 */
export function lerNumero(texto: string, idioma: Idioma): number | null {
  const limpo = texto.trim().replace(/^(R\$|US\$|\$)\s*/i, "");
  const [decimal, milhar] = idioma === "pt" ? [",", "."] : [".", ","];
  const d = `\\${decimal}`;
  const m = `\\${milhar}`;
  const ler = (regra: string) => new RegExp(`^(?:${regra})$`).test(limpo);

  // 1500 | 1.500 | 1.234.567,89 | 1,50 | ,5
  if (ler(`\\d+|[1-9]\\d{0,2}(${m}\\d{3})+(${d}\\d{1,4})?|\\d*${d}\\d{1,4}`)) {
    return Number(limpo.replaceAll(milhar, "").replace(decimal, "."));
  }
  // O separador do outro idioma só vale como decimal quando não pode ser milhar: 1.50 e 0.255, não 1.5000.
  if (ler(`\\d*${m}\\d{1,2}|0${m}\\d{1,4}`)) return Number(limpo.replace(milhar, "."));
  return null;
}

/** Reais por dólar, de 1 a 20 como na API. Nessa faixa não há milhar: vírgula e ponto são decimais. */
export function lerCotacao(texto: string): number | null {
  const limpo = texto.trim();
  if (!/^\d{1,2}([.,]\d{1,6})?$/.test(limpo)) return null;
  const numero = Number(limpo.replace(",", "."));
  return numero >= 1 && numero <= 20 ? numero : null;
}

/** Quantidade: inteiro de 1 a 10.000, o mesmo teto da API. */
export function lerQuantidade(texto: string): number | null {
  if (!/^\d+$/.test(texto.trim())) return null;
  const numero = Number(texto);
  return numero >= 1 && numero <= 10_000 ? numero : null;
}
