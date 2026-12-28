import type { ReactNode } from "react";

import { Reticula } from "./Reticula";

/**
 * Fundo de raridade atrás da imagem de um item: brilho na cor da raridade e a retícula de pontinhos.
 * A imagem (plana ou o ItemGiravel em 3D) vem como filho, por cima.
 * `forte` acende mais o brilho, para o item em destaque.
 */
export function VitrineRaridade({
  cor,
  children,
  forte = false,
  className = "",
}: {
  cor: string;
  children?: ReactNode;
  forte?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded-vitrine bg-[radial-gradient(ellipse_at_50%_45%,#141913,#070807_75%)] ${className}`}
    >
      <div
        aria-hidden
        className={`absolute top-1/2 left-1/2 aspect-square w-3/4 -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl transition-opacity duration-500 ${
          forte ? "opacity-40" : "opacity-30 group-hover:opacity-50"
        }`}
        style={{ background: cor }}
      />
      <Reticula cor={cor} />
      {children}
    </div>
  );
}
