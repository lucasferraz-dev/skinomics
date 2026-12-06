import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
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

import { t } from "../lib/idioma";
import type { PontoHistorico, PrevisaoItem } from "../api/itens";
import { formatarData, formatarDiaMes, formatarInteiro, formatarPreco } from "../lib/formato";
import { intervaloValido, type PontoGrafico, prepararGrafico } from "../lib/grafico";

const EIXO = { fill: "var(--color-apagado)", fontSize: 11, fontFamily: "var(--font-mono)" };

function Dica({ active, payload, previsao }: TooltipContentProps<TooltipValueType, string | number> & {
  previsao?: PrevisaoItem;
}) {
  const ponto = payload?.[0]?.payload as PontoGrafico | undefined;
  if (!active || !ponto) return null;
  const futuro = ponto.preco === null && ponto.precoPrevisto != null;
  const intervalo = intervaloValido(previsao);
  return (
    <div className="max-w-60 rounded-lg border border-borda bg-painel-alto px-3 py-2 shadow-xl">
      <p className="font-mono text-[11px] text-suave">{formatarData(ponto.data)}</p>
      <p className="mt-1 font-mono text-sm">{formatarPreco(futuro ? ponto.precoPrevisto! : ponto.preco!)}</p>
      {futuro ? (
        <>
          <p className="mt-1 font-mono text-[11px] text-destaque">{t("Média prevista", "Predicted average")}</p>
          {previsao?.janela_inicio && previsao.janela_fim && (
            <p className="mt-1 text-xs text-suave">
              {t(`De ${formatarData(previsao.janela_inicio)} a ${formatarData(previsao.janela_fim)}.`, `From ${formatarData(previsao.janela_inicio)} to ${formatarData(previsao.janela_fim)}.`)}
            </p>
          )}
          {previsao?.desatualizada && <p className="mt-1 text-xs text-suave">{t("Previsão desatualizada.", "Outdated forecast.")}</p>}
          {intervalo && (
            <p className="mt-1 font-mono text-[11px] text-suave">
              {t("Faixa de 80%", "80% range")}: {formatarPreco(intervalo.inferior)} – {formatarPreco(intervalo.superior)}
            </p>
          )}
          {previsao?.incerteza_elevada && <p className="mt-1 text-xs text-destaque">{t("Incerteza elevada", "High uncertainty")}</p>}
        </>
      ) : (
        <p className="font-mono text-[11px] text-apagado">
          {ponto.preenchido ? t("sem negociação no dia", "no trades that day") : t(`${formatarInteiro(ponto.volume ?? 0)} vendidos`, `${formatarInteiro(ponto.volume ?? 0)} sold`)}
        </p>
      )}
    </div>
  );
}

const ROTULO_PONTO = { fill: "var(--color-texto)", fontSize: 11, fontFamily: "var(--font-mono)" };

/**
 * Preço por dia com a previsão na ponta e, embaixo, as vendas de cada dia no mesmo eixo de datas
 * (dois gráficos, não dois eixos Y no mesmo). O maior, o menor e o último preço ficam escritos na
 * linha, para ler sem passar o mouse. As dicas dos dois andam juntas (syncId).
 */
export function GraficoHistorico({ pontos, previsao, altura }: {
  pontos: PontoHistorico[];
  previsao?: PrevisaoItem;
  altura?: number;
}) {
  const { dados, futuro } = prepararGrafico(pontos, previsao);
  const comPreco = dados.filter((ponto): ponto is PontoGrafico & { preco: number } => ponto.preco !== null);
  const maior = comPreco.reduce<(typeof comPreco)[number] | undefined>((a, b) => (!a || b.preco > a.preco ? b : a), undefined);
  const menor = comPreco.reduce<(typeof comPreco)[number] | undefined>((a, b) => (!a || b.preco < a.preco ? b : a), undefined);
  const ultimo = comPreco.at(-1);
  const dominioX: [string, number | string] = ["dataMin", futuro?.fim ?? "dataMax"];
  const dataDoEixo = (instante: number) => formatarDiaMes(new Date(instante).toISOString().slice(0, 10));

  return (
    <div>
      {futuro && (
        <div className="mb-4 flex flex-wrap items-center gap-x-5 gap-y-2 font-mono text-[11px] text-suave" aria-label={t("Legenda do gráfico", "Chart legend")}>
          <span className="inline-flex items-center gap-2">
            <span className="w-5 border-t-2 border-destaque" aria-hidden="true" />{t("Histórico", "History")}
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-5 border-t-2 border-dashed border-destaque" aria-hidden="true" />{t("Previsão", "Forecast")}
          </span>
          {futuro.previsao.desatualizada && <span className="text-apagado">{t("Previsão desatualizada", "Outdated forecast")}</span>}
          {futuro.intervalo && (
            <span className="inline-flex items-center gap-2">
              <span className="h-2.5 w-5 rounded-sm bg-destaque/15 ring-1 ring-destaque/40" aria-hidden="true" />{t("Intervalo de confiança (80%)", "Confidence interval (80%)")}
            </span>
          )}
        </div>
      )}
      <ResponsiveContainer width="100%" height={altura ?? 300}>
        <LineChart data={dados} syncId="historico" margin={{ top: 22, right: 0, bottom: 4, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-borda)" />
          <XAxis dataKey="instante" type="number" scale="time" domain={dominioX} hide />
          <YAxis
            orientation="right"
            domain={["auto", "auto"]}
            tickFormatter={(valor: number) => formatarPreco(valor).replace("US$", "").trim()}
            tick={EIXO}
            tickLine={false}
            axisLine={false}
            width={64}
          />
          {futuro && futuro.inicio !== futuro.fim && (
            <ReferenceArea
              className={futuro.intervalo ? "faixa-previsao" : "janela-previsao"}
              x1={futuro.inicio}
              x2={futuro.fim}
              y1={futuro.intervalo?.inferior}
              y2={futuro.intervalo?.superior}
              ifOverflow="extendDomain"
              fill="var(--color-destaque)"
              fillOpacity={futuro.intervalo ? 0.14 : 0.06}
              stroke="var(--color-destaque)"
              strokeOpacity={futuro.intervalo ? 0.4 : 0}
              strokeDasharray="3 3"
            />
          )}
          {futuro?.intervalo && (
            <ReferenceLine
              className="limites-previsao"
              segment={[
                { x: futuro.alvo, y: futuro.intervalo.inferior },
                { x: futuro.alvo, y: futuro.intervalo.superior },
              ]}
              ifOverflow="extendDomain" stroke="var(--color-destaque)" strokeOpacity={0.7}
            />
          )}
          {futuro && (
            <ReferenceLine
              x={futuro.base}
              stroke="var(--color-suave)"
              strokeOpacity={0.5}
              strokeDasharray="3 5"
            />
          )}
          <Tooltip
            content={(props) => <Dica {...props} previsao={futuro?.previsao} />}
            cursor={{ stroke: "var(--color-suave)", strokeDasharray: "3 3" }}
          />
          <Line
            type="linear"
            dataKey="preco"
            stroke="var(--color-destaque)"
            strokeWidth={1.75}
            dot={false}
            activeDot={{ r: 3, fill: "var(--color-destaque)", strokeWidth: 0 }}
            isAnimationActive={false}
          />
          {futuro && (
            <Line
              className="linha-previsao"
              type="linear"
              dataKey="precoPrevisto"
              stroke="var(--color-destaque)"
              strokeWidth={1.75}
              strokeDasharray="6 5"
              dot={({ cx, cy, payload }) => payload.preco === null ? (
                <circle
                  key="previsao" className="ponto-previsao" cx={cx} cy={cy} r={4}
                  fill="var(--color-painel)" stroke="var(--color-destaque)" strokeWidth={2}
                />
              ) : <g key={payload.data} />}
              activeDot={{ r: 5, fill: "var(--color-painel)", stroke: "var(--color-destaque)", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          )}
          {maior && <ReferenceDot x={maior.instante} y={maior.preco} r={3} fill="var(--color-destaque)" stroke="var(--color-fundo)" strokeWidth={2} label={{ ...ROTULO_PONTO, value: formatarPreco(maior.preco), position: "top" }} />}
          {menor && menor !== maior && <ReferenceDot x={menor.instante} y={menor.preco} r={3} fill="var(--color-destaque)" stroke="var(--color-fundo)" strokeWidth={2} label={{ ...ROTULO_PONTO, value: formatarPreco(menor.preco), position: "bottom" }} />}
          {ultimo && ultimo !== maior && ultimo !== menor && (
            <ReferenceDot x={ultimo.instante} y={ultimo.preco} r={3} fill="var(--color-destaque)" stroke="var(--color-fundo)" strokeWidth={2} label={{ ...ROTULO_PONTO, value: formatarPreco(ultimo.preco), position: "top" }} />
          )}
        </LineChart>
      </ResponsiveContainer>

      {/* Vendas por dia, alinhadas às datas do preço: mesmo domínio e mesma largura de eixo à direita. */}
      <p className="mt-3 font-mono text-[11px] text-apagado">{t("Vendas por dia", "Sales per day")}</p>
      <ResponsiveContainer width="100%" height={84}>
        <BarChart data={dados} syncId="historico" margin={{ top: 4, right: 0, bottom: 0, left: 0 }} barCategoryGap={1}>
          <XAxis
            dataKey="instante"
            type="number"
            scale="time"
            domain={dominioX}
            tickFormatter={dataDoEixo}
            tick={EIXO}
            tickLine={false}
            axisLine={false}
            minTickGap={48}
            tickMargin={8}
          />
          <YAxis
            orientation="right"
            tickFormatter={(valor: number) => formatarInteiro(valor)}
            tick={EIXO}
            tickLine={false}
            axisLine={false}
            width={64}
            tickCount={2}
          />
          <Tooltip content={(props) => <Dica {...props} previsao={futuro?.previsao} />} cursor={{ fill: "var(--color-painel-alto)" }} />
          <Bar dataKey="volume" fill="var(--color-suave)" fillOpacity={0.45} radius={[2, 2, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
      {!futuro && previsao?.disponivel && (
        <p className="mt-3 text-xs text-suave">{t("Esperando a previsão de hoje.", "Waiting for today's forecast.")}</p>
      )}
    </div>
  );
}
