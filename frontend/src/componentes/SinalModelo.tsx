import { useEffect, useState } from "react";

import { formatarDataNumerica } from "../lib/formato";
import { t } from "../lib/idioma";
import { type MotivoSemSinal, type NivelSinal, NIVEIS, type Sinal, TAXA_STEAM } from "../lib/sinal";
import { Rotulo, Variacao } from "./Basicos";

const ROTULO: Record<NivelSinal, () => string> = {
  baixa_forte: () => t("Baixa forte", "Strong bear"),
  baixa: () => t("Baixa", "Bear"),
  neutro: () => t("Neutro", "Neutral"),
  alta: () => t("Alta", "Bull"),
  alta_forte: () => t("Alta forte", "Strong bull"),
};

const EXPLICACAO: Record<NivelSinal, () => string> = {
  alta_forte: () => t("Mesmo no limite de baixo da faixa, o preço previsto fica acima do de hoje.", "Even at the low end of the range, the forecast stays above today's price."),
  alta: () => t("O centro da previsão está acima do preço de hoje, mas a faixa ainda inclui queda.", "The forecast's center is above today's price, but the range still includes a drop."),
  neutro: () => t("A previsão fica praticamente no preço de hoje.", "The forecast sits at about today's price."),
  baixa: () => t("O centro da previsão está abaixo do preço de hoje, mas a faixa ainda inclui alta.", "The forecast's center is below today's price, but the range still includes a rise."),
  baixa_forte: () => t("Mesmo no limite de cima da faixa, o preço previsto fica abaixo do de hoje.", "Even at the high end of the range, the forecast stays below today's price."),
};

const SEM_LEITURA: Record<MotivoSemSinal, () => string> = {
  sem_previsao: () => t("Ainda não há previsão com faixa para este horizonte.", "There's no forecast with a range for this horizon yet."),
  desatualizada: () => t("Sem leitura: a previsão é anterior ao preço de hoje.", "No reading: the forecast predates today's price."),
  piso: () => t("O item está no menor preço do mercado. Dali não cai, mas um centavo a mais não paga a taxa da Steam.", "The item sits at the market's lowest price. It can't fall, but one more cent won't pay Steam's fee."),
  pouco_volume: () => t("Pouca venda na semana: o preço de item pouco negociado engana.", "Few sales this week: a thinly traded price is misleading."),
  incerteza_alta: () => t("A faixa da previsão está larga demais para uma leitura.", "The forecast range is too wide for a reading."),
};

// Cor de cada nível, nas cores do tema: coral para queda, verde-limão para alta.
const COR: Record<NivelSinal, { cor: string; opacidade: number }> = {
  baixa_forte: { cor: "var(--color-queda)", opacidade: 1 },
  baixa: { cor: "var(--color-queda)", opacidade: 0.55 },
  neutro: { cor: "var(--color-suave)", opacidade: 0.6 },
  alta: { cor: "var(--color-destaque)", opacidade: 0.55 },
  alta_forte: { cor: "var(--color-destaque)", opacidade: 1 },
};

export const rotuloDoNivel = (nivel: NivelSinal) => ROTULO[nivel]();

/** Cabeça de touro em traço, no estilo dos ícones do site. */
export function IconeTouro({ tamanho = 16 }: { tamanho?: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M7.5 8.5C4.5 8.5 2.5 6.5 2.5 3.5c1.6 1.7 3.2 2 5 2h9c1.8 0 3.4-.3 5-2 0 3-2 5-5 5" />
      <path d="M7.5 7.5v5c0 4 2.2 8 4.5 8s4.5-4 4.5-8v-5" />
      <path d="M10 17.2h.01M14 17.2h.01M9.6 11.5h.01M14.4 11.5h.01" strokeWidth="2.4" />
    </svg>
  );
}

/** Cabeça de urso em traço. */
export function IconeUrso({ tamanho = 16 }: { tamanho?: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M7.3 7.1A2.6 2.6 0 1 1 4.6 10M16.7 7.1A2.6 2.6 0 1 0 19.4 10" />
      <path d="M12 6c-4.2 0-7 3.2-7 7.3S8 20 12 20s7-2.6 7-6.7S16.2 6 12 6z" />
      <path d="M10 15.6c1.2 1 2.8 1 4 0M9.4 11.8h.01M14.6 11.8h.01" />
      <path d="M12 13.6h.01" strokeWidth="2.6" />
    </svg>
  );
}

/**
 * Leitura do modelo numa régua do urso ao touro, em cinco faixas: a da leitura acende na cor dela e
 * cresce, as outras ficam apagadas. Embaixo, a leitura em palavra e os três casos da faixa.
 */
export function MedidorSinal({ sinal, horizonte, dataBase, carregando }: { sinal: Sinal; horizonte: number; dataBase?: string | null; carregando: boolean }) {
  const leitura = sinal.tipo === "leitura" ? sinal : null;
  // A faixa acende um quadro depois de montar, para a transição aparecer também na primeira leitura.
  const [aceso, setAceso] = useState<NivelSinal | undefined>();
  useEffect(() => {
    const quadro = requestAnimationFrame(() => setAceso(leitura?.nivel));
    return () => cancelAnimationFrame(quadro);
  }, [leitura?.nivel]);

  const ativo = leitura?.nivel;
  const velha = sinal.tipo === "sem" && sinal.motivo === "desatualizada";
  const corAtiva = ativo ? COR[ativo].cor : "var(--color-apagado)";

  return (
    <section data-tour="item-sinal">
      <div className="flex items-baseline justify-between gap-3">
        <Rotulo destaque>{t("Leitura do modelo", "Model reading")}</Rotulo>
        <span className="font-mono text-[11px] text-apagado">{t(`em ${horizonte} dias`, `in ${horizonte} days`)}</span>
      </div>

      <p className="mt-4 flex items-center gap-2 text-3xl leading-tight titulo" style={{ color: corAtiva }}>
        {ativo?.startsWith("alta") ? <IconeTouro tamanho={26} /> : ativo?.startsWith("baixa") ? <IconeUrso tamanho={26} /> : null}
        {carregando ? t("Lendo…", "Reading…") : ativo ? rotuloDoNivel(ativo) : velha ? t("Previsão antiga", "Outdated forecast") : t("Sem leitura", "No reading")}
      </p>

      <div
        role="img"
        aria-label={ativo ? rotuloDoNivel(ativo) : t("Sem leitura", "No reading")}
        className="mt-4 flex items-center gap-2.5"
      >
        <span className="text-queda"><IconeUrso /></span>
        <div className="flex h-4 flex-1 items-center gap-1">
          {NIVEIS.map((nivel) => (
            <span
              key={nivel}
              className="h-1.5 flex-1 rounded-full transition-[height,opacity] duration-500 ease-out"
              style={{
                background: COR[nivel].cor,
                opacity: nivel === aceso ? 1 : 0.14,
                height: nivel === aceso ? "0.875rem" : undefined,
              }}
            />
          ))}
        </div>
        <span className="text-destaque"><IconeTouro /></span>
      </div>

      <p className="mt-3 text-sm leading-relaxed text-suave">
        {carregando ? " " : leitura ? EXPLICACAO[leitura.nivel]() : sinal.tipo === "sem" ? SEM_LEITURA[sinal.motivo]() : ""}
      </p>

      {leitura && (
        <dl className="mt-4 grid grid-cols-3 gap-2">
          {(
            [
              [t("Pior caso", "Worst case"), leitura.piso],
              [t("Centro", "Center"), leitura.margem],
              [t("Melhor caso", "Best case"), leitura.teto],
            ] as const
          ).map(([rotulo, valor]) => (
            <div key={rotulo} className="flex flex-col-reverse justify-end gap-0.5 rounded-2xl bg-bloco-alto px-3 py-2.5">
              <dt className="text-[11px] text-apagado">{rotulo}</dt>
              <dd className="font-mono text-sm">
                <Variacao valor={valor} />
              </dd>
            </div>
          ))}
        </dl>
      )}

      <p className="mt-4 text-[11px] leading-relaxed text-apagado">
        {velha && dataBase ? t(`Última previsão: ${formatarDataNumerica(dataBase)}. `, `Latest forecast: ${formatarDataNumerica(dataBase)}. `) : ""}
        {t(
          `Para dar lucro, a alta precisa passar dos ${Math.round(TAXA_STEAM * 100)}% que a Steam cobra na venda.`,
          `To turn a profit, the rise has to beat the ${Math.round(TAXA_STEAM * 100)}% Steam takes on the sale.`,
        )}
      </p>
    </section>
  );
}

/** A leitura em texto colorido com o touro ou o urso, para os cards. Sem leitura, não aparece. */
export function SeloSinal({ sinal }: { sinal: Sinal }) {
  if (sinal.tipo !== "leitura") return null;
  const { nivel } = sinal;
  const forte = nivel.endsWith("forte");
  const cor = nivel.startsWith("alta") ? "text-destaque" : nivel.startsWith("baixa") ? "text-queda" : "text-suave";
  const titulo = `${t("Leitura do modelo em 7 dias", "7-day model reading")}: ${rotuloDoNivel(nivel)}`;
  return (
    <span title={titulo} className={`inline-flex shrink-0 items-center gap-1 text-[11px] whitespace-nowrap ${cor} ${forte ? "font-semibold" : ""}`}>
      {nivel.startsWith("alta") ? <IconeTouro tamanho={13} /> : nivel.startsWith("baixa") ? <IconeUrso tamanho={13} /> : null}
      {rotuloDoNivel(nivel)}
    </span>
  );
}
