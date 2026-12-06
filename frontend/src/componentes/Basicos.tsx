import { t } from "../lib/idioma";
import type { HTMLAttributes, ReactNode } from "react";

import { formatarVariacao } from "../lib/formato";

/** Rótulo em Cinzel (versalete). `destaque` o pinta de verde, para abrir seções. */
export function Rotulo({ children, destaque = false }: { children: ReactNode; destaque?: boolean }) {
  return (
    <span
      // inline-block: span comum ignora a margem vertical que o space-y-* do pai aplica.
      className={`inline-block font-rotulo text-[13px] font-semibold tracking-[0.06em] ${destaque ? "text-destaque" : "text-suave"}`}
    >
      {children}
    </span>
  );
}

export function Variacao({ valor, sufixo }: { valor: number | null | undefined; sufixo?: string }) {
  if (valor === null || valor === undefined) {
    return <span className="font-mono text-apagado">—</span>;
  }
  // A cor segue o número exibido: +0,04% aparece como "0,0%" e não deve ficar verde.
  const exibido = Math.round(valor * 1000);
  const cor = exibido > 0 ? "text-destaque" : exibido < 0 ? "text-queda" : "text-suave";
  return (
    <span className={`font-mono ${cor}`}>
      {formatarVariacao(valor)}
      {sufixo && <span className="text-apagado"> / {sufixo}</span>}
    </span>
  );
}

export function IconeItem({ url, nome, tamanho = 40 }: { url: string | null; nome: string; tamanho?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center overflow-hidden rounded-md border border-borda bg-painel-alto"
      style={{ width: tamanho, height: tamanho }}
    >
      {url ? (
        // A Steam serve a imagem no tamanho pedido no fim da URL.
        <img src={`${url}/${tamanho * 2}fx${tamanho * 2}f`} alt="" className="size-full object-contain p-1" />
      ) : (
        <span className="font-mono text-xs text-apagado">{nome.slice(0, 2).toUpperCase()}</span>
      )}
    </span>
  );
}

export function Painel({ children, className = "", ...resto }: { children: ReactNode; className?: string } & HTMLAttributes<HTMLElement>) {
  return (
    <section className={`rounded-xl border border-borda bg-painel ${className}`} {...resto}>
      {children}
    </section>
  );
}

export function Carregando({ texto = t("Carregando…", "Loading…") }: { texto?: string }) {
  return <p className="animate-pulse p-8 text-center font-mono text-xs text-apagado">{texto}</p>;
}

export function MensagemErro({ titulo, detalhe }: { titulo: string; detalhe?: string }) {
  return (
    <div className="p-8 text-center">
      <p className="text-texto">{titulo}</p>
      {detalhe && <p className="mt-1 text-sm text-suave">{detalhe}</p>}
    </div>
  );
}

/**
 * Faixa de luz que atravessa o botão da esquerda para a direita quando o mouse entra. O botão precisa
 * de `group/botao relative overflow-hidden`. Ao sair, a faixa volta sem animação, para não cruzar de volta.
 */
export function LuzBotao({ forte = false }: { forte?: boolean }) {
  return (
    <span
      aria-hidden
      className={`pointer-events-none absolute inset-y-0 left-0 w-1/2 -translate-x-full -skew-x-12 bg-linear-to-r from-transparent to-transparent transition-none group-hover/botao:translate-x-[300%] group-hover/botao:transition-transform group-hover/botao:duration-[1400ms] group-hover/botao:ease-in-out ${
        forte ? "via-white/50" : "via-white/15"
      }`}
    />
  );
}
