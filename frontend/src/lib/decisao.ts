/**
 * "Compro agora ou espero?": junta o preço de hoje contra os últimos 90 dias com a previsão de 7 dias.
 * O medidor do modelo (sinal.ts) diz para onde a previsão aponta; aqui a pergunta é a de quem vai
 * comprar: está barato, qual a chance de subir e qual a chance de revender com lucro depois da taxa.
 *
 * As chances saem da faixa de 80%, supondo que o log do preço futuro segue uma normal: o centro é o
 * preço previsto e a faixa cobre do décimo ao nonagésimo percentil. É uma aproximação do próprio modelo,
 * não uma garantia; a página mostra isso junto.
 */
import type { Sinal } from "./sinal";

export type Veredito = "comprar" | "esperar" | "sem_pressa" | "sem_leitura";
export type MotivoSemLeitura = "sem_previsao" | "desatualizada" | "pouco_historico" | "piso" | "pouco_volume" | "incerteza_alta";

export type Decisao = {
  veredito: Veredito;
  motivo?: MotivoSemLeitura;
  /** Fração dos dias da janela em que o preço esteve acima do de hoje (1 = o mais barato do período). */
  maisBaratoQue?: number;
  /** Preço de hoje sobre a mediana da janela, menos 1. */
  distanciaMediana?: number;
  chanceSubir?: number;
  /** Chance de o preço daqui a 7 dias, já sem a taxa da Steam, passar o de hoje. */
  chanceLucro?: number;
};

type Previsao = {
  disponivel: boolean;
  preco_base?: number | null;
  preco_previsto?: number | null;
  intervalo_inferior?: number | null;
  intervalo_superior?: number | null;
  nivel_confianca?: number | null;
  cobertura_teste?: number | null;
};

export const MINIMO_DIAS_HISTORICO = 30;
export const BARATO = 0.7;
export const CARO = 0.3;
/** "Comprar" pede preço baixo no histórico e uma chance de alta clara, não só um pouco acima de metade. */
export const CHANCE_COMPRA = 0.6;

/** Distribuição normal acumulada (Abramowitz e Stegun 7.1.26, erro abaixo de 1e-7). */
export function normalAcumulada(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const k = 1 / (1 + 0.3275911 * x);
  const erf = 1 - ((((1.061405429 * k - 1.453152027) * k + 1.421413741) * k - 0.284496736) * k + 0.254829592) * k * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/** Inversa da normal acumulada, por bisseção (só roda uma vez por item, a precisão sobra). */
export function quantilNormal(p: number): number {
  let baixo = -8;
  let alto = 8;
  for (let i = 0; i < 60; i++) {
    const meio = (baixo + alto) / 2;
    if (normalAcumulada(meio) < p) baixo = meio;
    else alto = meio;
  }
  return (baixo + alto) / 2;
}

/**
 * Quantos desvios a faixa cobre de cada lado. Usa a cobertura medida no teste quando existe: se a faixa
 * "de 80%" acertou só 76%, ela é mais estreita do que diz, e as chances sairiam confiantes demais.
 */
function quantilDaFaixa(nivel: number | null | undefined, cobertura: number | null | undefined): number {
  const real = cobertura != null && cobertura > 0.3 && cobertura < 0.99 ? cobertura : (nivel ?? 0.8);
  return quantilNormal((1 + real) / 2);
}

function mediana(valores: number[]): number {
  const ordenados = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 ? ordenados[meio]! : (ordenados[meio - 1]! + ordenados[meio]!) / 2;
}

/**
 * `sinal` é o do medidor (sinalDoModelo), para valerem as mesmas regras de piso, volume e faixa larga;
 * `taxa` é a TAXA_STEAM.
 */
export function decidir(precoHoje: number | null | undefined, historico: number[], previsao: Previsao | undefined, sinal: Sinal, taxa: number): Decisao {
  if (precoHoje == null || precoHoje <= 0 || historico.length < MINIMO_DIAS_HISTORICO) {
    return { veredito: "sem_leitura", motivo: "pouco_historico" };
  }
  const maisBaratoQue = historico.filter((preco) => preco > precoHoje).length / historico.length;
  const distanciaMediana = precoHoje / mediana(historico) - 1;
  const contexto = { maisBaratoQue, distanciaMediana };

  const base = previsao?.preco_base;
  const previsto = previsao?.preco_previsto;
  const inferior = previsao?.intervalo_inferior;
  const superior = previsao?.intervalo_superior;
  if (!previsao?.disponivel || base == null || previsto == null || inferior == null || superior == null || base <= 0 || inferior <= 0 || superior <= inferior) {
    return { veredito: "sem_leitura", motivo: "sem_previsao", ...contexto };
  }
  if (sinal.tipo === "sem") return { veredito: "sem_leitura", motivo: sinal.motivo, ...contexto };

  const centro = Math.log(previsto / base);
  const desvio = (Math.log(superior) - Math.log(inferior)) / (2 * quantilDaFaixa(previsao.nivel_confianca, previsao.cobertura_teste));
  const chanceSubir = normalAcumulada(centro / desvio);
  // O vendedor recebe o preço de venda dividido por (1 + taxa).
  const chanceLucro = normalAcumulada((centro - Math.log(1 + taxa)) / desvio);

  const barato = maisBaratoQue >= BARATO;
  const caro = maisBaratoQue <= CARO;
  const veredito: Veredito =
    barato && chanceSubir >= CHANCE_COMPRA ? "comprar" : (caro && chanceSubir < 0.6) || chanceSubir < 0.35 ? "esperar" : "sem_pressa";
  return { veredito, ...contexto, chanceSubir, chanceLucro };
}
