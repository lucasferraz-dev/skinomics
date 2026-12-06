/**
 * Retícula de quadrinho atrás do item: pontinhos na cor da raridade, mais fortes num canto e sumindo
 * em direção ao outro. É só textura; fica fraca de propósito.
 */
export function Reticula({ cor, canto = "100% 0%", className = "" }: { cor: string; canto?: string; className?: string }) {
  const mascara = `radial-gradient(ellipse at ${canto}, black 0%, transparent 95%)`;
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 ${className}`}
      style={{
        backgroundImage: `radial-gradient(color-mix(in srgb, ${cor} 70%, transparent) 1.1px, transparent 1.7px)`,
        backgroundSize: "6px 6px",
        maskImage: mascara,
        WebkitMaskImage: mascara,
      }}
    />
  );
}
