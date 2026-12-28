import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  type TooltipValueType,
  XAxis,
  YAxis,
} from "recharts";

import type { PontoHistorico } from "../api/itens";
import type { PrevisaoConferida } from "../api/placar";
import { formatarData, formatarDiaMes, formatarInteiro, formatarPreco } from "../lib/formato";
import { t } from "../lib/idioma";

const EIXO = { fill: "var(--color-apagado)", fontSize: 11, fontFamily: "var(--font-mono)" };
const ROTULO = { fontSize: 11, fontFamily: "var(--font-mono)" };
const DIA = 86_400_000;

type Ponto = PontoHistorico & { instante: number; previsto?: number };

/** Quatro ou cinco marcas em números redondos (1, 2, 2,5 ou 5 vezes uma potência de 10) cobrindo o intervalo. */
function marcasRedondas(de: number, ate: number): number[] {
  const bruto = (ate - de) / 4 || Math.abs(ate) || 1;
  const potencia = 10 ** Math.floor(Math.log10(bruto));
  const passo = [1, 2, 2.5, 5, 10].map((m) => m * potencia).find((p) => p >= bruto)!;
  const inicio = Math.floor(de / passo) * passo;
  const marcas: number[] = [];
  for (let valor = inicio; valor < ate + passo; valor += passo) marcas.push(Number(valor.toFixed(6)));
  return marcas;
}

const instanteDe = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

function Dica({ active, payload, conferida }: TooltipContentProps<TooltipValueType, string | number> & { conferida: PrevisaoConferida }) {
  const ponto = payload?.[0]?.payload as Ponto | undefined;
  if (!active || !ponto) return null;
  const alvo = ponto.data === conferida.data_alvo;
  const base = ponto.data === conferida.data_base;
  return (
    <div className="max-w-60 rounded-2xl border border-bloco-borda bg-bloco-alto px-3.5 py-2.5 shadow-xl">
      <p className="font-mono text-[11px] text-suave">{formatarData(ponto.data)}</p>
      <p className="mt-1 font-mono text-sm">{formatarPreco(ponto.preco)}</p>
      {base && <p className="mt-1 font-mono text-[11px] text-destaque">{t("Dia em que a previsão foi feita", "Day the forecast was made")}</p>}
      {alvo && (
        <>
          <p className="mt-1 font-mono text-[11px] text-destaque">{t(`Previsto: ${formatarPreco(conferida.preco_previsto)}`, `Forecast: ${formatarPreco(conferida.preco_previsto)}`)}</p>
          {conferida.intervalo_inferior != null && conferida.intervalo_superior != null && (
            <p className="mt-1 font-mono text-[11px] text-suave">
              {t("Faixa de 80%", "80% range")}: {formatarPreco(conferida.intervalo_inferior)} – {formatarPreco(conferida.intervalo_superior)}
            </p>
          )}
        </>
      )}
      {!base && !alvo && (
        <p className="font-mono text-[11px] text-apagado">
          {ponto.preenchido ? t("sem negociação no dia", "no trades that day") : t(`${formatarInteiro(ponto.volume)} vendidos`, `${formatarInteiro(ponto.volume)} sold`)}
        </p>
      )}
    </div>
  );
}

/**
 * Uma previsão que já venceu, desenhada com as peças do gráfico do item: a linha cheia é o preço que
 * aconteceu, o tracejado sai do preço do dia da previsão até o preço previsto (bolinha vazada), a caixa
 * é a faixa de 80% no dia-alvo e o ponto cheio é onde o preço foi de fato, verde se a direção bateu e
 * coral se não.
 */
export function GraficoConferido({ conferida, pontos, altura = 360 }: { conferida: PrevisaoConferida; pontos: PontoHistorico[]; altura?: number }) {
  const base = instanteDe(conferida.data_base);
  const alvo = instanteDe(conferida.data_alvo);
  const dados: Ponto[] = pontos.map((p) => ({ ...p, instante: instanteDe(p.data) }));
  // O tracejado liga dois pontos só: o preço de quando a previsão foi feita e o previsto no dia-alvo.
  for (const ponto of dados) {
    if (ponto.instante === base) ponto.previsto = conferida.preco_base;
    if (ponto.instante === alvo) ponto.previsto = conferida.preco_previsto;
  }
  const cor = conferida.acertou_direcao ? "var(--color-destaque)" : "var(--color-queda)";
  const faixa = conferida.intervalo_inferior != null && conferida.intervalo_superior != null
    ? { inferior: conferida.intervalo_inferior, superior: conferida.intervalo_superior }
    : null;
  // Escala do preço focada na previsão: sem os 5% mais extremos de cada ponta (um dia de venda isolada a
  // 3 vezes o preço achataria o resto), mas sempre com o preço-base, o previsto, o real e a faixa.
  const precos = dados.map((p) => p.preco).sort((a, b) => a - b);
  const quantil = (q: number) => precos[Math.min(precos.length - 1, Math.max(0, Math.round(q * (precos.length - 1))))] ?? conferida.preco_base;
  const essenciais = [conferida.preco_base, conferida.preco_previsto, conferida.preco_real, ...(faixa ? [faixa.inferior, faixa.superior] : [])];
  const piso = Math.min(quantil(0.05), ...essenciais);
  const teto = Math.max(quantil(0.95), ...essenciais);
  const folga = (teto - piso) * 0.12 || teto * 0.05;
  const marcas = marcasRedondas(Math.max(0, piso - folga), teto + folga);
  const dominioY: [number, number] = [marcas[0]!, marcas.at(-1)!];
  // Rótulos do previsto e do real em lados opostos, para não se atropelarem no mesmo dia.
  const realAcima = conferida.preco_real >= conferida.preco_previsto;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[11px] text-suave" aria-label={t("Legenda do gráfico", "Chart legend")}>
        <span className="inline-flex items-center gap-2">
          <span className="w-5 border-t-2 border-destaque" aria-hidden="true" />{t("Preço que aconteceu", "Actual price")}
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-5 border-t-2 border-dashed border-destaque" aria-hidden="true" />{t("Previsão", "Forecast")}
        </span>
        {faixa && (
          <span className="inline-flex items-center gap-2">
            <span className="h-2.5 w-5 rounded-sm bg-destaque/15 ring-1 ring-destaque/40" aria-hidden="true" />{t("Faixa de 80%", "80% range")}
          </span>
        )}
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-1.5 rounded-t-sm bg-destaque/35" aria-hidden="true" />{t("Vendas por dia", "Sales per day")}
        </span>
      </div>
      <ResponsiveContainer width="100%" height={altura}>
        <ComposedChart data={dados} margin={{ top: 22, right: 0, bottom: 0, left: 0 }} barCategoryGap={1}>
          <CartesianGrid vertical={false} stroke="var(--color-bloco-borda)" />
          <XAxis
            dataKey="instante"
            type="number"
            scale="time"
            // Folga depois do alvo: a faixa e os rótulos do dia-alvo não colam na borda nem no eixo.
            domain={["dataMin", Math.max(alvo + 3 * DIA, dados.at(-1)?.instante ?? 0)]}
            tickFormatter={(instante: number) => formatarDiaMes(new Date(instante).toISOString().slice(0, 10))}
            tick={EIXO}
            tickLine={false}
            axisLine={false}
            minTickGap={48}
            tickMargin={10}
          />
          <YAxis yAxisId="vendas" hide domain={[0, (maximo: number) => Math.max(maximo, 1) * 5]} />
          <Bar yAxisId="vendas" dataKey="volume" fill="var(--color-destaque)" fillOpacity={0.22} radius={[2, 2, 0, 0]} isAnimationActive={false} />
          <YAxis
            orientation="right"
            domain={dominioY}
            ticks={marcas}
            allowDataOverflow
            tickFormatter={(valor: number) => formatarPreco(valor).replace("US$", "").trim()}
            tick={EIXO}
            tickLine={false}
            axisLine={false}
            width={64}
          />
          {faixa && (
            <ReferenceArea
              x1={alvo - DIA}
              x2={alvo + DIA}
              y1={faixa.inferior}
              y2={faixa.superior}
              fill="var(--color-destaque)"
              fillOpacity={0.14}
              stroke="var(--color-destaque)"
              strokeOpacity={0.4}
              strokeDasharray="3 3"
            />
          )}
          <ReferenceLine x={base} stroke="var(--color-suave)" strokeOpacity={0.5} strokeDasharray="3 5" />
          <Tooltip
            content={(props) => <Dica {...props} conferida={conferida} />}
            cursor={{ stroke: "var(--color-suave)", strokeDasharray: "3 3" }}
          />
          <Line type="linear" dataKey="preco" stroke="var(--color-destaque)" strokeWidth={1.75} dot={false} activeDot={{ r: 3, fill: "var(--color-destaque)", strokeWidth: 0 }} isAnimationActive={false} />
          <Line
            type="linear"
            dataKey="previsto"
            stroke="var(--color-destaque)"
            strokeWidth={1.75}
            strokeDasharray="6 5"
            connectNulls
            dot={false}
            activeDot={false}
            isAnimationActive={false}
          />
          <ReferenceDot
            x={alvo}
            y={conferida.preco_previsto}
            r={4}
            fill="var(--color-painel)"
            stroke="var(--color-destaque)"
            strokeWidth={2}
            label={{ ...ROTULO, fill: "var(--color-suave)", value: t(`Previsto ${formatarPreco(conferida.preco_previsto)}`, `Forecast ${formatarPreco(conferida.preco_previsto)}`), position: "left", offset: 10 }}
          />
          <ReferenceDot
            x={alvo}
            y={conferida.preco_real}
            r={5}
            fill={cor}
            stroke="var(--color-bloco)"
            strokeWidth={2}
            label={{ ...ROTULO, fill: "var(--color-texto)", value: t(`Foi ${formatarPreco(conferida.preco_real)}`, `Ended ${formatarPreco(conferida.preco_real)}`), position: realAcima ? "top" : "bottom" }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
