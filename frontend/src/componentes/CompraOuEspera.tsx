import { type HorizontePrevisao, type ItemResumo, useHistorico, usePrevisao } from "../api/itens";
import { type Decisao, decidir, type MotivoSemLeitura, type Veredito } from "../lib/decisao";
import { diasAntes } from "../lib/formato";
import { t } from "../lib/idioma";
import { previsaoDesatualizada, sinalDoModelo, TAXA_STEAM } from "../lib/sinal";
import { Rotulo } from "./Basicos";
import { textoPrevisaoAntiga } from "./PrevisaoAntiga";

const HORIZONTE: HorizontePrevisao = 7;
const JANELA_DIAS = 90;
// Instala o bot na conta da pessoa (integration_type=1), para usar em qualquer conversa, até em DM.
const LINK_DISCORD = "https://discord.com/oauth2/authorize?client_id=1577868284592660582&integration_type=1&scope=applications.commands";

const VEREDITO: Record<Veredito, { titulo: () => string; cor: string }> = {
  comprar: { titulo: () => t("Bom momento para comprar", "Good time to buy"), cor: "var(--color-destaque)" },
  esperar: { titulo: () => t("Melhor esperar", "Better to wait"), cor: "var(--color-queda)" },
  sem_pressa: { titulo: () => t("Sem pressa", "No rush"), cor: "var(--color-texto)" },
  sem_leitura: { titulo: () => t("Sem resposta segura", "No reliable answer"), cor: "var(--color-apagado)" },
};

const SEM_LEITURA: Record<MotivoSemLeitura, () => string> = {
  sem_previsao: () => t("Ainda não há previsão de 7 dias com faixa para este item.", "There's no 7-day forecast with a range for this item yet."),
  desatualizada: () => textoPrevisaoAntiga(),
  pouco_historico: () => t("O item tem pouco histórico para comparar com os últimos 90 dias.", "The item has too little history to compare with the last 90 days."),
  piso: () => t("Está no menor preço do mercado: não cai, mas também não dá lucro depois da taxa.", "It's at the market's lowest price: it can't fall, but it won't profit after the fee either."),
  pouco_volume: () => t("Vende pouco: o preço de item pouco negociado engana.", "It sells little: a thinly traded price is misleading."),
  incerteza_alta: () => t("A previsão está incerta demais para uma resposta.", "The forecast is too uncertain for an answer."),
};

// Uma frase só: o motivo principal da resposta. Os números ficam embaixo, para quem quiser conferir.
function explicacao(decisao: Decisao): string {
  if (decisao.veredito === "sem_leitura") return SEM_LEITURA[decisao.motivo ?? "sem_previsao"]();
  if (decisao.veredito === "comprar") return t("Está barato perto dos últimos 90 dias e o modelo espera alta.", "It's cheap compared to the last 90 days and the model expects a rise.");
  if (decisao.veredito === "esperar") {
    return (decisao.maisBaratoQue ?? 1) <= 0.3
      ? t("Está caro perto dos últimos 90 dias.", "It's expensive compared to the last 90 days.")
      : t("O modelo vê pouca chance de subir nesta semana.", "The model sees little chance of a rise this week.");
  }
  return t("Nada indica que o preço vá mudar muito nesta semana.", "Nothing suggests the price will move much this week.");
}

function Numero({ valor, rotulo }: { valor: string; rotulo: string }) {
  return (
    // dt antes do dd no HTML (leitor de tela lê o nome primeiro); na tela o número vem em cima.
    <div className="flex flex-col-reverse justify-end gap-2 rounded-2xl bg-bloco-alto p-4 sm:p-5">
      <dt className="text-sm text-suave">{rotulo}</dt>
      <dd className="titulo text-3xl leading-none">{valor}</dd>
    </div>
  );
}

const porcento = (fracao: number) => `${Math.round(fracao * 100)}%`;

/**
 * "Compro agora ou espero?": a pergunta de quem chega na página, respondida com o histórico de 90 dias e
 * a previsão de 7 dias. Fica fora do horizonte escolhido na lateral, que serve para a previsão detalhada.
 */
export function CompraOuEspera({ item }: { item: ItemResumo }) {
  const inicio = item.data_preco ? diasAntes(item.data_preco, JANELA_DIAS) : undefined;
  const historico = useHistorico(item.id, inicio, item.data_preco !== null);
  const previsao = usePrevisao(item.id, HORIZONTE);
  const carregando = historico.isPending || previsao.isPending;

  const decisao = decidir(
    item.preco_atual,
    (historico.data ?? []).map((ponto) => ponto.preco),
    previsao.data,
    sinalDoModelo(previsao.data, item.volume_7d, item.data_preco),
    TAXA_STEAM,
  );
  // Previsão velha: no lugar do veredito, de quando ela é. Comparar com o preço de hoje daria uma
  // resposta com cara de atual feita sobre outro preço.
  const velha = previsaoDesatualizada(previsao.data, item.data_preco);
  const visual = velha ? { titulo: () => t("Previsão antiga", "Outdated forecast"), cor: "var(--color-suave)" } : VEREDITO[decisao.veredito];
  const comNumeros = !carregando && decisao.veredito !== "sem_leitura";

  return (
    <section data-tour="item-decisao" data-tv={t("Compro ou espero?", "Buy or wait?")} className="bloco grid gap-6 p-6 sm:p-8 lg:grid-cols-2 lg:items-center lg:gap-8">
      <div className="space-y-2">
        <Rotulo destaque>{t("Compro agora ou espero?", "Buy now or wait?")}</Rotulo>
        <p className="text-4xl leading-tight titulo" style={{ color: carregando ? "var(--color-apagado)" : visual.cor }}>
          {carregando ? t("Pensando…", "Thinking…") : visual.titulo()}
        </p>
        <p className="max-w-md text-suave">
          {carregando ? " " : velha ? textoPrevisaoAntiga(previsao.data?.data_base) : explicacao(decisao)}
        </p>
      </div>

      {/* O histórico de 90 dias não depende da previsão: continua valendo com ela velha. */}
      {!carregando && velha && decisao.maisBaratoQue != null && (
        <dl className="grid grid-cols-2 gap-3 sm:gap-4">
          <Numero valor={porcento(decisao.maisBaratoQue)} rotulo={t("dos últimos 90 dias foram mais caros", "of the last 90 days were pricier")} />
        </dl>
      )}

      {comNumeros && (
        <dl className="grid grid-cols-2 gap-3 sm:gap-4">
          {decisao.maisBaratoQue != null && (
            <Numero valor={porcento(decisao.maisBaratoQue)} rotulo={t("dos últimos 90 dias foram mais caros", "of the last 90 days were pricier")} />
          )}
          {decisao.chanceSubir != null && (
            <Numero valor={porcento(decisao.chanceSubir)} rotulo={t("de chance de subir em 7 dias", "chance of rising in 7 days")} />
          )}
        </dl>
      )}

      <p className="text-xs text-apagado lg:col-span-2">
        {t("Pergunte também no Discord com ", "Ask on Discord too with ")}
        <span className="font-mono text-suave">{t("/preco", "/price")}</span>
        {". "}
        <a href={LINK_DISCORD} target="_blank" rel="noopener noreferrer" className="text-destaque underline-offset-4 hover:underline">
          {t("Adicionar o bot", "Add the bot")} ↗
        </a>
      </p>
    </section>
  );
}
