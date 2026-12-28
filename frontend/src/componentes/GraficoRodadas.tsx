import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  type TooltipValueType,
  XAxis,
  YAxis,
} from "recharts";

import type { Placar } from "../api/placar";
import { formatarData, formatarDiaMes, formatarInteiro } from "../lib/formato";
import { t } from "../lib/idioma";

export type MetricaPlacar = "direcao" | "faixa";

// Mesmas medidas do gráfico de histórico do item: eixo mono pequeno, rótulos dos pontos em texto claro.
const EIXO = { fill: "var(--color-apagado)", fontSize: 11, fontFamily: "var(--font-mono)" };
const ROTULO_PONTO = { fill: "var(--color-texto)", fontSize: 11, fontFamily: "var(--font-mono)" };

/** A linha de comparação de cada métrica: o chute (uma em três) ou o que a faixa promete (80%). */
export const REFERENCIA: Record<MetricaPlacar, { valor: number; nome: () => string }> = {
  direcao: { valor: 100 / 3, nome: () => t("Chute (33%)", "Guessing (33%)") },
  faixa: { valor: 80, nome: () => t("Prometido (80%)", "Promised (80%)") },
};

type Ponto = { data: string; taxa: number | null; acertos: number; base: number; total: number };

function Dica({ active, payload, metrica }: TooltipContentProps<TooltipValueType, string | number> & { metrica: MetricaPlacar }) {
  const ponto = payload?.[0]?.payload as Ponto | undefined;
  if (!active || !ponto) return null;
  return (
    <div className="max-w-60 rounded-2xl border border-bloco-borda bg-bloco-alto px-3.5 py-2.5 shadow-xl">
      <p className="font-mono text-[11px] text-suave">{t(`Previsões de ${formatarData(ponto.data)}`, `Forecasts from ${formatarData(ponto.data)}`)}</p>
      {ponto.taxa === null ? (
        <p className="mt-1 text-xs text-suave">{t("Sem faixa nesta rodada.", "No range in this round.")}</p>
      ) : (
        <>
          <p className="mt-1 font-mono text-sm">{Math.round(ponto.taxa)}%</p>
          <p className="font-mono text-[11px] text-apagado">
            {metrica === "direcao"
              ? t(`${ponto.acertos} de ${ponto.base} acertaram a direção`, `${ponto.acertos} of ${ponto.base} got the direction`)
              : t(`${ponto.acertos} de ${ponto.base} dentro da faixa`, `${ponto.acertos} of ${ponto.base} inside the range`)}
          </p>
        </>
      )}
    </div>
  );
}

/**
 * Acerto de cada rodada (o dia em que as previsões foram feitas), desenhado como o gráfico de histórico
 * do item: a linha verde é a taxa, as barras apagadas no rodapé são quantas previsões a rodada teve
 * (escala própria e escondida, presa ao quinto de baixo; o número exato fica na dica) e o tracejado é a
 * referência: o chute, para a direção, ou os 80% prometidos, para a faixa. O maior, o menor e o último
 * valor ficam escritos na linha.
 */
export function GraficoRodadas({ placar, metrica, altura = 320 }: { placar: Placar; metrica: MetricaPlacar; altura?: number }) {
  const dados: Ponto[] = placar.rodadas.map((r) => {
    const base = metrica === "direcao" ? r.total : r.com_faixa ?? 0;
    const acertos = metrica === "direcao" ? r.acertos : r.dentro_da_faixa ?? 0;
    return {
      data: r.data_base,
      taxa: base > 0 ? (acertos / base) * 100 : null,
      acertos,
      base,
      total: r.total,
    };
  });
  const comTaxa = dados.filter((p): p is Ponto & { taxa: number } => p.taxa !== null);
  const maior = comTaxa.reduce<(typeof comTaxa)[number] | undefined>((a, b) => (!a || b.taxa > a.taxa ? b : a), undefined);
  const menor = comTaxa.reduce<(typeof comTaxa)[number] | undefined>((a, b) => (!a || b.taxa < a.taxa ? b : a), undefined);
  const ultimo = comTaxa.at(-1);
  const referencia = REFERENCIA[metrica];
  const porcento = (valor: number) => `${Math.round(valor)}%`;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[11px] text-suave" aria-label={t("Legenda do gráfico", "Chart legend")}>
        <span className="inline-flex items-center gap-2">
          <span className="w-5 border-t-2 border-destaque" aria-hidden="true" />
          {metrica === "direcao" ? t("Acerto da direção", "Direction hit rate") : t("Dentro da faixa", "Inside the range")}
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-5 border-t border-dashed border-suave" aria-hidden="true" />{referencia.nome()}
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-1.5 rounded-t-sm bg-destaque/35" aria-hidden="true" />{t("Previsões na rodada", "Forecasts in the round")}
        </span>
      </div>
      <ResponsiveContainer width="100%" height={altura}>
        <ComposedChart data={dados} margin={{ top: 22, right: 0, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-bloco-borda)" />
          {/* Rodada é um evento, não um dia do calendário: ficam a distâncias iguais, mesmo com semanas sem previsão no meio. */}
          <XAxis
            dataKey="data"
            type="category"
            padding={{ left: 24, right: 24 }}
            tickFormatter={formatarDiaMes}
            tick={EIXO}
            tickLine={false}
            axisLine={false}
            minTickGap={16}
            tickMargin={10}
          />
          <YAxis yAxisId="previsoes" hide domain={[0, (maximo: number) => Math.max(maximo, 1) * 5]} />
          <Bar yAxisId="previsoes" dataKey="total" fill="var(--color-destaque)" fillOpacity={0.22} radius={[2, 2, 0, 0]} barSize={12} isAnimationActive={false} />
          <YAxis
            orientation="right"
            domain={[0, 100]}
            ticks={[0, 25, 50, 75, 100]}
            tickFormatter={porcento}
            tick={EIXO}
            tickLine={false}
            axisLine={false}
            width={48}
          />
          <ReferenceLine y={referencia.valor} stroke="var(--color-suave)" strokeOpacity={0.6} strokeDasharray="3 5" />
          <Tooltip
            content={(props) => <Dica {...props} metrica={metrica} />}
            cursor={{ stroke: "var(--color-suave)", strokeDasharray: "3 3" }}
          />
          <Line
            type="linear"
            dataKey="taxa"
            stroke="var(--color-destaque)"
            strokeWidth={1.75}
            connectNulls
            dot={{ r: 2.5, fill: "var(--color-destaque)", strokeWidth: 0 }}
            activeDot={{ r: 4, fill: "var(--color-destaque)", stroke: "var(--color-bloco)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
          {maior && <ReferenceDot x={maior.data} y={maior.taxa} r={3} fill="var(--color-destaque)" stroke="var(--color-bloco)" strokeWidth={2} label={{ ...ROTULO_PONTO, value: porcento(maior.taxa), position: "top" }} />}
          {menor && menor !== maior && <ReferenceDot x={menor.data} y={menor.taxa} r={3} fill="var(--color-destaque)" stroke="var(--color-bloco)" strokeWidth={2} label={{ ...ROTULO_PONTO, value: porcento(menor.taxa), position: "bottom" }} />}
          {ultimo && ultimo !== maior && ultimo !== menor && (
            <ReferenceDot x={ultimo.data} y={ultimo.taxa} r={3} fill="var(--color-destaque)" stroke="var(--color-bloco)" strokeWidth={2} label={{ ...ROTULO_PONTO, value: porcento(ultimo.taxa), position: "top" }} />
          )}
        </ComposedChart>
      </ResponsiveContainer>
      <p className="mt-3 font-mono text-[11px] text-apagado">
        {t(
          `${formatarInteiro(dados.length)} rodadas, de ${formatarData(dados[0]!.data)} a ${formatarData(dados.at(-1)!.data)}`,
          `${formatarInteiro(dados.length)} rounds, from ${formatarData(dados[0]!.data)} to ${formatarData(dados.at(-1)!.data)}`,
        )}
      </p>
    </div>
  );
}
