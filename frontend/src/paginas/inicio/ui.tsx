import type { ReactNode } from "react";
import { Link } from "react-router";

import { LuzBotao, Rotulo } from "../../componentes/Basicos";

export function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-10 ${className}`}>{children}</div>;
}

/** Seta que anda um pouco para a direita quando o mouse passa no botão. */
export function SetaTrocando() {
  return (
    <span aria-hidden className="inline-block transition-transform duration-150 group-hover/botao:translate-x-1">
      →
    </span>
  );
}

/** Botão principal: bloco verde. No hover só passa uma luz; a cor não muda. Só um por tela. */
export function BotaoPrimario({ para, children }: { para: string; children: ReactNode }) {
  return (
    <Link
      to={para}
      className="group/botao relative inline-flex items-center gap-3 overflow-hidden rounded-2xl bg-destaque px-6 py-3.5 text-sm font-semibold whitespace-nowrap text-fundo active:translate-y-px"
    >
      <LuzBotao forte />
      {children}
      <SetaTrocando />
    </Link>
  );
}

const CLASSE_SECUNDARIO = {
  md: "px-5 py-3.5 text-sm",
  sm: "px-3 py-1.5 text-xs rounded-xl!",
};

/**
 * Ação secundária: borda e texto cinza; no hover só passa uma luz. Mesma altura do principal.
 * Vira link interno (`para`), âncora (`href`) ou botão (`aoClicar`).
 */
export function BotaoSecundario({
  para,
  href,
  aoClicar,
  icone,
  tamanho = "md",
  className = "",
  children,
}: {
  para?: string;
  href?: string;
  aoClicar?: () => void;
  icone?: ReactNode;
  tamanho?: keyof typeof CLASSE_SECUNDARIO;
  className?: string;
  children: ReactNode;
}) {
  const classe = `group/botao inline-flex shrink-0 cursor-pointer items-center gap-2 relative overflow-hidden rounded-2xl bg-bloco-alto whitespace-nowrap text-texto active:translate-y-px ${CLASSE_SECUNDARIO[tamanho]} ${className}`;
  const conteudo = (
    <>
      <LuzBotao />
      <span>{children}</span>
      {icone && <span className="inline-flex">{icone}</span>}
    </>
  );
  if (para) {
    return (
      <Link to={para} className={classe}>
        {conteudo}
      </Link>
    );
  }
  if (href) {
    // Link de fora do site abre em outra aba, para não perder a página atual.
    const externo = /^https?:/.test(href);
    return (
      <a href={href} className={classe} {...(externo && { target: "_blank", rel: "noopener noreferrer" })}>
        {conteudo}
      </a>
    );
  }
  return (
    <button type="button" onClick={aoClicar} className={classe}>
      {conteudo}
    </button>
  );
}

/**
 * Título grande. Rótulo em cima e uma frase curta embaixo só quando a seção precisa.
 */
export function CabecalhoSecao({
  rotulo,
  titulo,
  texto,
  selo,
  extra,
  nivel = 2,
}: {
  /** 1 quando o cabeçalho é o título da página (fora da landing). */
  nivel?: 1 | 2;
  rotulo?: string;
  titulo: ReactNode;
  texto?: string;
  selo?: string;
  /** Coisa pequena alinhada à direita do título, como uma contagem. */
  extra?: ReactNode;
}) {
  const Titulo = nivel === 1 ? "h1" : "h2";
  const tamanho = nivel === 1 ? "text-4xl sm:text-5xl" : "text-3xl sm:text-4xl";
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-3">
        {rotulo && <Rotulo destaque>{rotulo}</Rotulo>}
        <Titulo data-poleiro="texto" className={`leading-[1.08] titulo ${tamanho}`}>{titulo}</Titulo>
        {texto && <p className="max-w-xl text-suave">{texto}</p>}
        {selo && <span className="inline-block font-rotulo text-xs font-semibold tracking-[0.06em] text-apagado">{selo}</span>}
      </div>
      {extra && <span className="font-mono text-xs text-apagado">{extra}</span>}
    </div>
  );
}

/**
 * Escolha entre poucas opções (período, horizonte, grade ou lista): pílulas numa trilha escura, como o
 * menu do layout em grade. A escolhida fica clara; as outras, apagadas.
 */
export function Abas<T extends string | number>({
  opcoes,
  valor,
  aoMudar,
  rotulo,
  className = "",
  ...resto
}: {
  opcoes: { valor: T; rotulo: ReactNode; titulo?: string }[];
  valor: T;
  aoMudar: (valor: T) => void;
  /** Nome do grupo para leitor de tela. */
  rotulo: string;
  className?: string;
  "data-tour"?: string;
}) {
  return (
    <div role="group" aria-label={rotulo} className={`inline-flex items-center gap-1 rounded-2xl bg-bloco p-1 ${className}`} {...resto}>
      {opcoes.map((opcao) => {
        const ativa = opcao.valor === valor;
        return (
          <button
            key={String(opcao.valor)}
            type="button"
            aria-pressed={ativa}
            title={opcao.titulo}
            onClick={() => aoMudar(opcao.valor)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-xs transition-colors ${
              ativa ? "bg-bloco-alto text-texto" : "text-apagado hover:text-texto"
            }`}
          >
            {opcao.rotulo}
          </button>
        );
      })}
    </div>
  );
}
