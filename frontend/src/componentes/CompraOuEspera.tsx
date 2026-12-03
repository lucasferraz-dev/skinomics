import { type HorizontePrevisao, type ItemResumo, useHistorico, usePrevisao } from "../api/itens";
import { type Decisao, decidir, type MotivoSemLeitura, type Veredito } from "../lib/decisao";
import { diasAntes, formatarPreco, formatarVariacao } from "../lib/formato";
import { t } from "../lib/idioma";
import { sinalDoModelo, TAXA_STEAM } from "../lib/sinal";
import { Painel, Rotulo } from "./Basicos";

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
  pouco_historico: () => t("O item tem pouco histórico para comparar com os últimos 90 dias.", "The item has too little history to compare with the last 90 days."),
  piso: () => t("Está no menor preço do mercado: não cai, mas também não dá lucro depois da taxa.", "It's at the market's lowest price: it can't fall, but it won't profit after the fee either."),
  pouco_volume: () => t("Vende pouco: o preço de item pouco negociado engana.", "It sells little: a thinly traded price is misleading."),
  incerteza_alta: () => t("A previsão está incerta demais para uma resposta.", "The forecast is too uncertain for an answer."),
};

function explicacao(decisao: Decisao): string {
  if (decisao.veredito === "sem_leitura") return SEM_LEITURA[decisao.motivo ?? "sem_previsao"]();
  const barato = (decisao.maisBaratoQue ?? 0) >= 0.7;
  const caro = (decisao.maisBaratoQue ?? 1) <= 0.3;
  const sobe = (decisao.chanceSubir ?? 0) >= 0.5;
  const preco = barato ? t("Está barato perto dos últimos 90 dias", "It's cheap compared to the last 90 days")
    : caro ? t("Está caro perto dos últimos 90 dias", "It's expensive compared to the last 90 days")
    : t("Está num preço comum para os últimos 90 dias", "It's at a typical price for the last 90 days");
  const rumo = sobe ? t("e o modelo vê mais chance de subir do que de cair.", "and the model sees more chance of rising than falling.")
    : t("e o modelo não vê alta pela frente.", "and the model doesn't see a rise ahead.");
  // Quase sempre a alta de uma semana não paga a taxa: a resposta vale para quem quer o item, não para revender.
  const revenda = (decisao.chanceLucro ?? 0) < 0.1
    ? t(" Para usar ou guardar, vale a leitura; para revender em uma semana, a taxa da Steam come o ganho.", " To use or hold, the reading stands; to resell within a week, the Steam fee eats the gain.")
    : "";
  return `${preco} ${rumo}${revenda}`;
}

function Barra({ fracao, cor }: { fracao: number; cor: string }) {
  return (
    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-painel-alto" aria-hidden>
      <div className="h-full rounded-full transition-[width] duration-700" style={{ width: `${Math.round(fracao * 100)}%`, background: cor }} />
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
    sinalDoModelo(previsao.data, item.volume_7d),
    TAXA_STEAM,
  );
  const visual = VEREDITO[decisao.veredito];
  const lucroEm = previsao.data?.preco_base != null ? previsao.data.preco_base * (1 + TAXA_STEAM) : null;

  return (
    <Painel data-tour="item-decisao" data-tv={t("Compro ou espero?", "Buy or wait?")} className="grid gap-6 rounded-2xl p-5 sm:p-6 lg:grid-cols-[1fr_1.4fr] lg:items-center">
      <div className="space-y-2">
        <Rotulo destaque>{t("Compro agora ou espero?", "Buy now or wait?")}</Rotulo>
        <p className="text-3xl leading-tight titulo" style={{ color: carregando ? "var(--color-apagado)" : visual.cor }}>
          {carregando ? t("Pensando…", "Thinking…") : visual.titulo()}
        </p>
        <p className="text-sm leading-relaxed text-suave">{carregando ? " " : explicacao(decisao)}</p>
      </div>

      <dl className="grid gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-xs text-suave">{t("Comparado aos últimos 90 dias", "Against the last 90 days")}</dt>
          <dd className="mt-1 font-mono text-lg">
            {decisao.maisBaratoQue != null ? t(`mais barato que ${porcento(decisao.maisBaratoQue)} dos dias`, `cheaper than ${porcento(decisao.maisBaratoQue)} of days`) : "—"}
          </dd>
          {decisao.maisBaratoQue != null && <Barra fracao={decisao.maisBaratoQue} cor="var(--color-destaque)" />}
          {decisao.distanciaMediana != null && (
            <p className="mt-1.5 font-mono text-[11px] text-apagado">
              {t(`${formatarVariacao(decisao.distanciaMediana)} da mediana`, `${formatarVariacao(decisao.distanciaMediana)} vs. median`)}
            </p>
          )}
        </div>
        <div>
          <dt className="text-xs text-suave">{t("Chance de subir em 7 dias", "Chance of rising in 7 days")}</dt>
          <dd className="mt-1 font-mono text-lg">{decisao.chanceSubir != null ? porcento(decisao.chanceSubir) : "—"}</dd>
          {decisao.chanceSubir != null && <Barra fracao={decisao.chanceSubir} cor="var(--color-texto)" />}
        </div>
        <div>
          <dt className="text-xs text-suave">{t("Chance de lucro revendendo", "Chance of profit reselling")}</dt>
          <dd className="mt-1 font-mono text-lg">{decisao.chanceLucro != null ? porcento(decisao.chanceLucro) : "—"}</dd>
          {decisao.chanceLucro != null && <Barra fracao={decisao.chanceLucro} cor="var(--color-destaque)" />}
          {decisao.chanceLucro != null && lucroEm != null && (
            <p className="mt-1.5 font-mono text-[11px] text-apagado">
              {t(`precisa passar de ${formatarPreco(lucroEm)} (taxa da Steam)`, `needs to beat ${formatarPreco(lucroEm)} (Steam fee)`)}
            </p>
          )}
        </div>
      </dl>

      <p className="text-[11px] text-apagado lg:col-span-2">
        {t(
          "As chances saem da faixa de 80% da previsão de 7 dias. É uma estimativa do modelo, não recomendação de investimento.",
          "Chances come from the 7-day forecast's 80% range. It's a model estimate, not investment advice.",
        )}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borda pt-4 lg:col-span-2">
        <p className="text-sm text-suave">
          {t("Pergunte isso no Discord, em qualquer conversa: ", "Ask this in Discord, in any chat: ")}
          <span className="font-mono text-texto">{t("/preco", "/price")}</span>
        </p>
        <a
          href={LINK_DISCORD}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-lg border border-borda px-4 py-2 text-sm text-texto transition-colors hover:border-destaque hover:text-destaque"
        >
          {t("Adicionar ao Discord", "Add to Discord")}
        </a>
      </div>
    </Painel>
  );
}
