import { localeAtual } from "./idioma";

/** Formatador criado no idioma atual (e reaproveitado enquanto ele não muda). */
function porIdioma<F>(criar: (locale: string) => F): () => F {
  const cache = new Map<string, F>();
  return () => {
    const locale = localeAtual();
    if (!cache.has(locale)) cache.set(locale, criar(locale));
    return cache.get(locale)!;
  };
}

// Datas da API chegam como "AAAA-MM-DD" (dia, sem hora). Tudo aqui trata o dia em UTC
// para o fuso do navegador não empurrar a data para o dia anterior.

const moeda = porIdioma((locale) => new Intl.NumberFormat(locale, { style: "currency", currency: "USD" }));
const moedaFina = porIdioma((locale) => new Intl.NumberFormat(locale, {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 3,
}));
const percentual = porIdioma((locale) => new Intl.NumberFormat(locale, {
  style: "percent",
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
}));
const inteiro = porIdioma((locale) => new Intl.NumberFormat(locale));
const diaMes = porIdioma((locale) => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", timeZone: "UTC" }));
const dataCompleta = porIdioma((locale) => new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }));

/** Item barato varia na terceira casa (US$ 0,255); acima de um dólar, duas casas bastam. */
export function formatarPreco(valor: number): string {
  return (valor < 1 ? moedaFina : moeda)().format(valor);
}

const ganho = porIdioma((locale) => new Intl.NumberFormat(locale, { style: "currency", currency: "USD", signDisplay: "exceptZero" }));

/** Ganho ou perda em dólar, sempre com o sinal: "+US$ 3,20", "-US$ 1,05". */
export function formatarResultado(valor: number): string {
  return ganho().format(valor);
}

/** 0.042 → "+4,2%" */
export function formatarVariacao(fracao: number): string {
  return percentual().format(fracao);
}

export function formatarInteiro(valor: number): string {
  return inteiro().format(valor);
}

function paraData(iso: string): Date {
  // Instante com hora (ex.: quando o item entrou na lista): vale o dia no fuso de quem está vendo.
  if (iso.includes("T")) {
    const instante = new Date(iso);
    return new Date(Date.UTC(instante.getFullYear(), instante.getMonth(), instante.getDate()));
  }
  const [ano = 0, mes = 1, dia = 1] = iso.split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1, dia));
}

/** "2026-10-01" → "01 OUT" (eixo do gráfico) */
export function formatarDiaMes(iso: string): string {
  return diaMes().format(paraData(iso)).replace(" de ", " ").replace(".", "").toUpperCase();
}

/** "2026-10-01" → "1 de out. de 2026" */
export function formatarData(iso: string): string {
  return dataCompleta().format(paraData(iso));
}

const instante = porIdioma((locale) => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }));

/** Data e hora completas da API (ex.: quando entrou na lista), no fuso de quem está vendo. */
export function formatarInstante(iso: string): string {
  return instante().format(new Date(iso));
}

export function diasAntes(iso: string, dias: number): string {
  const data = paraData(iso);
  data.setUTCDate(data.getUTCDate() - dias);
  return data.toISOString().slice(0, 10);
}

// Em inglês, "12/5/26" engana (5 de dezembro ou 12 de maio?): lá vai o mês por extenso, "Dec 5, 2026".
const dataNumerica = porIdioma((locale) => new Intl.DateTimeFormat(locale, {
  ...(locale === "pt-BR" ? { day: "2-digit", month: "2-digit", year: "numeric" } : { dateStyle: "medium" }),
  timeZone: "UTC",
}));

/** "2026-11-21" → "21/11/2026", ou "Nov 21, 2026" em inglês (cabe numa linha em cards estreitos) */
export function formatarDataNumerica(iso: string): string {
  return dataNumerica().format(paraData(iso));
}
