import { type CSSProperties, useEffect, useRef } from "react";

// Quanto o item vira, em graus, com o mouse em cima e quando é arrastado.
const MAX_HOVER = { x: 14, y: 24 };
const MAX_ARRASTO = 40;
// Cópias escuras atrás da imagem, cada uma mais funda: com o item virado, viram a espessura dele.
const CAMADAS = [2, 4, 6, 8, 10];

/**
 * Imagem do item que vira em 3D: segue o mouse, gira quando arrastada e volta ao lugar com mola.
 * O PNG é plano, então a espessura vem das cópias escuras e o brilho segue o cursor só onde há item.
 */
export function ItemGiravel({ src, alt, className = "" }: { src: string; alt: string; className?: string }) {
  const caixa = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = caixa.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // O mouse conta no card inteiro em volta do item, não só no quadrado da imagem.
    const area = el.parentElement ?? el;
    area.style.cursor = "grab";
    area.style.touchAction = "pan-y";

    const alvo = { x: 0, y: 0, gx: 50, gy: 30, brilho: 0 };
    const atual = { ...alvo };
    let arrasto: { x0: number; ry0: number } | null = null;
    let quadro = 0;

    const pintar = () => {
      let parado = true;
      for (const k of ["x", "y", "gx", "gy", "brilho"] as const) {
        const d = alvo[k] - atual[k];
        atual[k] += d * 0.12;
        if (Math.abs(d) > 0.01) parado = false;
      }
      el.style.setProperty("--rx", `${atual.x}deg`);
      el.style.setProperty("--ry", `${atual.y}deg`);
      el.style.setProperty("--ryn", `${atual.y}`);
      el.style.setProperty("--gx", `${atual.gx}%`);
      el.style.setProperty("--gy", `${atual.gy}%`);
      el.style.setProperty("--brilho", `${atual.brilho}`);
      quadro = parado ? 0 : requestAnimationFrame(pintar);
    };
    const animar = () => {
      if (!quadro) quadro = requestAnimationFrame(pintar);
    };

    const mover = (e: PointerEvent) => {
      const r = area.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width;
      const py = (e.clientY - r.top) / r.height;
      // O reflexo fica na imagem, então a posição dele é medida no quadrado dela.
      const ri = el.getBoundingClientRect();
      alvo.gx = ((e.clientX - ri.left) / ri.width) * 100;
      alvo.gy = ((e.clientY - ri.top) / ri.height) * 100;
      alvo.brilho = 1;
      if (arrasto) {
        alvo.y = Math.max(-MAX_ARRASTO, Math.min(MAX_ARRASTO, arrasto.ry0 + (e.clientX - arrasto.x0) * 0.35));
      } else if (e.pointerType === "mouse") {
        alvo.y = (px - 0.5) * 2 * MAX_HOVER.y;
        alvo.x = -(py - 0.5) * 2 * MAX_HOVER.x;
      }
      animar();
    };
    const soltar = () => {
      arrasto = null;
      area.style.cursor = "grab";
    };
    const sair = () => {
      soltar();
      Object.assign(alvo, { x: 0, y: 0, gx: 50, gy: 30, brilho: 0 });
      animar();
    };
    const apertar = (e: PointerEvent) => {
      // Botões e links do card (como "Outro item") continuam só clicáveis.
      if ((e.target as Element).closest("a, button")) return;
      arrasto = { x0: e.clientX, ry0: alvo.y };
      area.style.cursor = "grabbing";
      area.setPointerCapture(e.pointerId);
    };
    const levantar = (e: PointerEvent) => {
      soltar();
      // No toque não há "mouse em cima": solto o dedo, o item volta ao lugar.
      if (e.pointerType !== "mouse") sair();
    };

    area.addEventListener("pointermove", mover);
    area.addEventListener("pointerdown", apertar);
    area.addEventListener("pointerup", levantar);
    area.addEventListener("pointercancel", sair);
    area.addEventListener("pointerleave", sair);
    return () => {
      cancelAnimationFrame(quadro);
      area.removeEventListener("pointermove", mover);
      area.removeEventListener("pointerdown", apertar);
      area.removeEventListener("pointerup", levantar);
      area.removeEventListener("pointercancel", sair);
      area.removeEventListener("pointerleave", sair);
    };
  }, []);

  const mascara: CSSProperties = {
    maskImage: `url("${src}")`,
    maskSize: "contain",
    maskRepeat: "no-repeat",
    maskPosition: "center",
  };

  return (
    <div
      ref={caixa}
      className={`pointer-events-none [perspective:900px] ${className}`}
    >
      {/* Sombra no chão: anda para o lado oposto ao giro. */}
      <div
        aria-hidden
        className="absolute -bottom-[6%] left-1/2 h-[10%] w-[70%] rounded-[50%] bg-black/70 blur-xl"
        style={{ transform: "translateX(calc(-50% - var(--ryn, 0) * 0.6%)) scaleX(calc(1 - var(--ryn, 0) * 0.004))" }}
      />
      <div
        className="relative size-full [transform-style:preserve-3d]"
        style={{ transform: "rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))" }}
      >
        {CAMADAS.map((z) => (
          <img
            key={z}
            src={src}
            alt=""
            aria-hidden
            draggable={false}
            className="absolute inset-0 size-full object-contain brightness-[0.18]"
            style={{ transform: `translateZ(-${z}px)` }}
          />
        ))}
        <img src={src} alt={alt} draggable={false} className="relative size-full object-contain drop-shadow-[0_18px_30px_rgba(0,0,0,0.6)]" />
        {/* Reflexo que segue o cursor, recortado no formato do item. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 mix-blend-overlay"
          style={{
            ...mascara,
            opacity: "var(--brilho, 0)",
            background: "radial-gradient(circle at var(--gx, 50%) var(--gy, 30%), rgba(255,255,255,0.85), transparent 45%)",
          }}
        />
      </div>
    </div>
  );
}
