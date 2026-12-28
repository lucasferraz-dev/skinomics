import type { CSSProperties, ReactNode } from "react";
import { Link } from "react-router";

import { Adesivo } from "./Adesivo";

// Ícones de traço (24×24), no mesmo estilo dos demais da landing.
export const ICONES = {
  itens: "M12 3 3 7.5l9 4.5 9-4.5zM3 12l9 4.5 9-4.5M3 16.5 12 21l9-4.5",
  calendario: "M7 3v3m10-3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm3 8h3v3H8z",
  oportunidade: "M3 17l6-6 4 4 7-7m0 0h-5m5 0v5",
  horizonte: "M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0z",
  preco: "M3 12V4h8l10 10-8 8zM7.5 8.5h.01",
  volume: "M5 20v-5M10 20V9M15 20v-8M20 20V4",
  variacao: "M3 17l6-6 4 4 7-7m0 0h-5m5 0v5",
} as const;

export type Indicador = {
  rotulo: string;
  valor: ReactNode;
  detalhe: string;
  icone: keyof typeof ICONES;
  para?: string;
  /** Dado em espera (ex.: previsões atrás dos preços): o bloco fica tracejado, sem fundo. */
  espera?: boolean;
  /** O que aparece escrito embaixo do adesivo quando ele é descolado. */
  verso: { rotulo: string; valor: ReactNode; extra?: string };
};

// Os indicadores são blocos da grade que também são adesivos: dá para descolar puxando a ponta (ver
// Adesivo.tsx), e um reflexo de vinil passa ao mover o mouse. O verde fica para ganhos e ações; aqui
// só o ícone leva a cor. Um dado em espera vira um bloco tracejado.
const TINTAS = {
  bloco: {
    "--fundo": "var(--color-bloco)",
    "--contorno": "var(--color-bloco-borda)",
    "--numero": "var(--color-texto)",
    "--rotulo": "var(--color-suave)",
    "--detalhe": "var(--color-apagado)",
    "--icone-fundo": "var(--color-bloco-alto)",
    "--icone-traco": "var(--color-destaque)",
    "--verso": "#2b3427",
  },
  espera: {
    "--fundo": "var(--color-fundo)",
    "--contorno": "#3a413b",
    "--traco": "dashed",
    "--numero": "var(--color-texto)",
    "--rotulo": "var(--color-suave)",
    "--detalhe": "var(--color-suave)",
    "--icone-fundo": "var(--color-bloco-alto)",
    "--icone-traco": "var(--color-suave)",
    "--verso": "#2b3427",
  },
} as const;

export function CardIndicador({ rotulo, valor, detalhe, icone, para, verso, espera }: Indicador) {
  return (
    <Adesivo
      estilo={TINTAS[espera ? "espera" : "bloco"] as unknown as CSSProperties}
      para={para}
      titulo={detalhe}
      verso={verso}
      frente={
        <>
          {/* Reflexo do vinil: desliza pelo adesivo quando o mouse passa */}
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,transparent_38%,rgba(255,255,255,0.28)_47%,transparent_56%)] bg-[length:250%_100%] bg-[position:100%_0] transition-[background-position] duration-700 group-hover:bg-[position:0%_0]"
          />
          {/* Ícone à esquerda do rótulo: o canto de cima à direita fica livre para os chaveiros da vitrine. */}
          <div className="relative flex w-full items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[var(--icone-fundo)]">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--icone-traco)" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d={ICONES[icone]} />
              </svg>
            </span>
            <span className="min-w-0 truncate text-[15px] text-[var(--rotulo)]">
              {rotulo}
              {para && <span aria-hidden> ↗</span>}
            </span>
          </div>
          <div className="relative mt-auto min-w-0 pt-4 pr-6">
            <p className="titulo text-[2rem] leading-none text-[var(--numero)] sm:text-[2.3rem] lg:text-[1.9rem] xl:text-[2.2rem]">{valor}</p>
            <p className="mt-2 truncate text-[13px] text-[var(--detalhe)]">{detalhe}</p>
          </div>
        </>
      }
    />
  );
}

/**
 * Os mesmos números sem adesivo, para as páginas internas: os adesivos ficam só na landing,
 * para não virarem carimbo em toda tela.
 */
export function LinhaIndicadores({ indicadores, ...resto }: { indicadores: Indicador[]; "data-tour"?: string; "data-tv"?: string }) {
  return (
    <dl className="grid grid-cols-2 gap-y-6 py-2 lg:grid-cols-4" {...resto}>
      {indicadores.map(({ rotulo, valor, detalhe, para }) => {
        const numero = <span className="titulo text-2xl leading-tight text-texto sm:text-3xl">{valor}</span>;
        return (
          <div key={rotulo} className="min-w-0 pr-5">
            <dt className="text-xs text-apagado">{rotulo}</dt>
            <dd className="mt-1">
              {para ? (
                <Link to={para} className="transition-colors hover:text-destaque">
                  {numero}
                </Link>
              ) : (
                numero
              )}
            </dd>
            <dd className="mt-1 truncate font-mono text-[11px] text-apagado" title={detalhe}>
              {detalhe}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
