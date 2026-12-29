import { t } from "../../lib/idioma";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router";

import { LuzBotao } from "../Basicos";
import { avisar, EVENTO_TUTORIAL } from "../mascote/eventos";
import { falasDoPasso, type Passo, tutorialDaRota } from "./passos";

type Caixa = { x: number; y: number; w: number; h: number };

const FOLGA = 8;
const MARGEM = 16;
// Altura que os mascotes de plantão ocupam no canto com as duas falas abertas.
const ALTURA_CANTO = 330;

/** Área (na tela) que cobre todos os elementos visíveis do seletor. */
function caixaDo(seletor: string): Caixa | null {
  const caixas = [...document.querySelectorAll(seletor)]
    .map((el) => el.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0);
  if (!caixas.length) return null;
  const x = Math.min(...caixas.map((r) => r.left));
  const y = Math.min(...caixas.map((r) => r.top));
  const w = Math.max(...caixas.map((r) => r.right)) - x;
  const h = Math.max(...caixas.map((r) => r.bottom)) - y;
  return { x: x - FOLGA, y: y - FOLGA, w: w + FOLGA * 2, h: h + FOLGA * 2 };
}

// Acima do alvo: os mascotes pousam na borda de cima dele e falam em balões por cima da cabeça.
const ESPACO_MASCOTES = 150;

/**
 * Rola a página até o alvo ficar abaixo do header, com espaço em cima para os mascotes e os balões
 * deles e embaixo para o balão de explicação. Alvo mais alto que a tela fica com o topo à vista.
 */
function rolarAte(seletor: string) {
  const el = document.querySelector(seletor);
  // O header e o canto fixo dos mascotes ficam sempre à vista: não há o que rolar.
  if (!el || el.closest("header, [data-fixo]")) return;
  const r = el.getBoundingClientRect();
  // O header é fixo no topo; se um dia não for e tiver rolado para fora, o topo livre é o da tela.
  const topoLivre = Math.max(0, document.querySelector("header")?.getBoundingClientRect().bottom ?? 0);
  const alturaLivre = window.innerHeight - topoLivre;
  const sobra = alturaLivre - r.height - 220;
  const destino = window.scrollY + r.top - topoLivre - Math.max(ESPACO_MASCOTES, sobra / 2);
  window.scrollTo({ top: Math.max(0, destino), behavior: "smooth" });
}

/** Botão redondo t("Como usar", "How to use"): uma bolinha com um ponto de interrogação que de tempos em tempos pula e gira. */
export function BotaoComoUsar() {
  const { pathname } = useLocation();
  const tutorial = tutorialDaRota(pathname);
  const passos = tutorial?.passos;
  const chave = tutorial?.chave ?? pathname;
  const [aberto, setAberto] = useState(false);
  // O tutorial só abre pelo botão. Na primeira visita a uma página com aviso (a landing), um ponto
  // pulsando no botão mostra que ele existe; some quando a pessoa abre o tutorial uma vez.
  const [mostrarAviso, setMostrarAviso] = useState(() => Boolean(tutorial?.avisoPrimeiraVisita) && !jaViu(chave));
  useEffect(() => setMostrarAviso(Boolean(tutorial?.avisoPrimeiraVisita) && !jaViu(chave)), [chave, tutorial?.avisoPrimeiraVisita]);

  if (!passos) return null;

  const abrir = () => {
    marcarVisto(chave);
    setMostrarAviso(false);
    setAberto(true);
  };
  const fechar = () => setAberto(false);

  return (
    <>
      <button
        type="button"
        data-tour="como-usar"
        onClick={abrir}
        aria-label={t("Como usar esta página", "How to use this page")}
        title={t("Como usar", "How to use")}
        className="group/ajuda relative grid size-8 shrink-0 cursor-pointer place-items-center rounded-full transition-colors duration-300 hover:bg-bloco-alto hover:text-texto"
      >
        <span className="grid size-[14px] place-items-center rounded-full border border-destaque/45 bg-destaque-fundo font-mono text-[9px] leading-none font-semibold text-destaque transition-colors duration-300 group-hover/ajuda:border-destaque group-hover/ajuda:bg-destaque group-hover/ajuda:text-fundo motion-safe:animate-[interrogacao_5s_ease-in-out_infinite] group-hover/ajuda:[animation-duration:1.4s]">
          ?
        </span>
        {mostrarAviso && (
          <span aria-hidden className="pointer-events-none absolute top-1 right-1 grid size-2 place-items-center">
            <span className="absolute size-2 rounded-full bg-destaque/60 motion-safe:animate-ping" />
            <span className="size-1.5 rounded-full bg-destaque" />
          </span>
        )}
      </button>
      {aberto && <Tutorial passos={passosNaTela(passos)} aoFechar={fechar} />}
    </>
  );
}

/**
 * Só os passos cuja parte está na página agora: sem login, por exemplo, Alertas e Minha lista mostram
 * só o convite para entrar; no celular, alguns botões do header somem. Um passo apontando para o nada deixaria o balão solto no meio da tela.
 */
function passosNaTela(passos: Passo[]): Passo[] {
  const visiveis = passos.filter((passo) => caixaDo(passo.alvo));
  return visiveis.length ? visiveis : passos;
}

// Já abriu o tutorial desta página: tira o ponto de aviso do botão.
const CHAVE_VISTO = "skinomics:tutorial-visto:";

function jaViu(pagina: string) {
  try {
    return localStorage.getItem(CHAVE_VISTO + pagina) === "1";
  } catch {
    // Sem acesso ao armazenamento (aba anônima bloqueada etc.), não mostra o aviso a cada visita.
    return true;
  }
}

function marcarVisto(pagina: string) {
  try {
    localStorage.setItem(CHAVE_VISTO + pagina, "1");
  } catch {
    /* sem armazenamento: só não lembra */
  }
}

/**
 * Passeio guiado: escurece a página, deixa clara só a parte explicada (que continua interativa) e mostra
 * um balão com o que ela faz. O destaque acompanha o alvo a cada quadro, porque há coisas que se mexem
 * (o corvo, os chaveiros) e a página pode rolar.
 */
function Tutorial({ passos, aoFechar }: { passos: Passo[]; aoFechar: () => void }) {
  const [indice, setIndice] = useState(0);
  const [caixa, setCaixa] = useState<Caixa | null>(null);
  const [alturaBalao, setAlturaBalao] = useState(180);
  const balao = useRef<HTMLDivElement>(null);
  const passo = passos[indice]!;
  const ultimo = indice === passos.length - 1;

  const avancar = () => (ultimo ? aoFechar() : setIndice(indice + 1));
  const voltar = () => indice > 0 && setIndice(indice - 1);

  const mostrada = useRef<Caixa | null>(null);
  useEffect(() => {
    rolarAte(passo.alvo);
    // O corvo e a coruja vão junto até a parte explicada e comentam.
    avisar(EVENTO_TUTORIAL, { alvo: document.querySelector(passo.alvo), titulo: passo.titulo, ...falasDoPasso(passo.alvo) });
  }, [passo]);
  useEffect(() => () => avisar(EVENTO_TUTORIAL, null), []);

  // O destaque desliza até o novo alvo logo após trocar de passo e depois cola nele.
  useEffect(() => {
    let quadro = 0;
    const inicio = performance.now();
    let atual = mostrada.current;
    const seguir = () => {
      const alvo = caixaDo(passo.alvo);
      if (alvo) {
        const deslizando = performance.now() - inicio < 600 && atual;
        const k = deslizando ? 0.25 : 1;
        atual = atual
          ? {
              x: atual.x + (alvo.x - atual.x) * k,
              y: atual.y + (alvo.y - atual.y) * k,
              w: atual.w + (alvo.w - atual.w) * k,
              h: atual.h + (alvo.h - atual.h) * k,
            }
          : alvo;
        mostrada.current = atual;
        setCaixa((antes) =>
          antes &&
          Math.abs(antes.x - atual!.x) < 0.5 &&
          Math.abs(antes.y - atual!.y) < 0.5 &&
          Math.abs(antes.w - atual!.w) < 0.5 &&
          Math.abs(antes.h - atual!.h) < 0.5
            ? antes
            : atual,
        );
      }
      quadro = requestAnimationFrame(seguir);
    };
    quadro = requestAnimationFrame(seguir);
    return () => cancelAnimationFrame(quadro);
  }, [passo.alvo]);

  useLayoutEffect(() => {
    if (balao.current) setAlturaBalao(balao.current.offsetHeight);
  }, [indice]);

  useEffect(() => {
    const teclas = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") aoFechar();
      else if (evento.key === "ArrowRight" || evento.key === "Enter") avancar();
      else if (evento.key === "ArrowLeft") voltar();
    };
    window.addEventListener("keydown", teclas);
    return () => window.removeEventListener("keydown", teclas);
  });

  // Balão abaixo do alvo; se não couber, acima; se nenhum couber (alvo alto), no rodapé da tela.
  const vw = typeof window === "undefined" ? 1024 : window.innerWidth;
  const vh = typeof window === "undefined" ? 768 : window.innerHeight;
  const larguraBalao = Math.min(360, vw - MARGEM * 2);
  let balaoX = MARGEM;
  let balaoY = vh - alturaBalao - MARGEM;
  if (caixa) {
    balaoX = Math.min(Math.max(caixa.x, MARGEM), vw - larguraBalao - MARGEM);
    if (caixa.y + caixa.h + 12 + alturaBalao < vh - MARGEM) balaoY = caixa.y + caixa.h + 12;
    else if (caixa.y - 12 - alturaBalao > MARGEM) balaoY = caixa.y - 12 - alturaBalao;
    else balaoX = vw - larguraBalao - MARGEM;
  }
  // Não cobre os mascotes de plantão no canto (nem as falas deles): passa para a esquerda deles ou acima.
  // As falas surgem depois de trocar o passo, então a área delas acima dos mascotes já fica reservada.
  const canto = typeof document === "undefined" ? null : document.querySelector("[data-fixo]")?.getBoundingClientRect();
  const fixo = canto && { left: canto.left, right: canto.right, bottom: canto.bottom, top: Math.min(canto.top, canto.bottom - ALTURA_CANTO) };
  if (fixo && balaoX < fixo.right && balaoX + larguraBalao > fixo.left && balaoY < fixo.bottom && balaoY + alturaBalao > fixo.top) {
    if (fixo.left - 12 - larguraBalao >= MARGEM) balaoX = fixo.left - 12 - larguraBalao;
    else balaoY = Math.max(MARGEM, fixo.top - 12 - alturaBalao);
  }

  // Quatro faixas transparentes em volta do buraco bloqueiam cliques no resto da página.
  const c = caixa ?? { x: vw / 2, y: vh / 2, w: 0, h: 0 };
  const bloqueio = "fixed bg-transparent";

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={t("Como usar", "How to use")} className="fixed inset-0 z-[100] transition-opacity duration-300 starting:opacity-0">
      <div className={bloqueio} style={{ left: 0, top: 0, width: vw, height: Math.max(0, c.y) }} />
      <div className={bloqueio} style={{ left: 0, top: c.y + c.h, width: vw, bottom: 0 }} />
      <div className={bloqueio} style={{ left: 0, top: c.y, width: Math.max(0, c.x), height: c.h }} />
      <div className={bloqueio} style={{ left: c.x + c.w, top: c.y, right: 0, height: c.h }} />

      {/* O buraco: a sombra gigante escurece tudo em volta, e ele deixa a parte explicada clara. */}
      <div
        aria-hidden
        className="pointer-events-none fixed rounded-vitrine shadow-[0_0_0_200vmax_rgba(0,0,0,0.78)] ring-2 ring-destaque/70"
        style={{ left: c.x, top: c.y, width: c.w, height: c.h }}
      />

      <div
        ref={balao}
        key={indice}
        aria-live="polite"
        className="fixed space-y-3 rounded-vitrine border border-bloco-borda bg-bloco p-5 shadow-[0_16px_48px_rgba(0,0,0,0.8)] transition-[opacity,translate] duration-300 starting:translate-y-1 starting:opacity-0"
        style={{ left: balaoX, top: balaoY, width: larguraBalao }}
      >
        {/* Em que etapa está, quantas faltam e a saída, sempre à vista. */}
        <div className="flex items-center justify-between gap-3">
          <p className="font-mono text-xs">
            <span className="text-destaque">
              {t("Etapa", "Step")} {indice + 1}
            </span>
            <span className="text-apagado">/{passos.length}</span>
          </p>
          {!ultimo && (
            <button
              type="button"
              onClick={aoFechar}
              className="-my-1 -mr-2 cursor-pointer rounded-full px-2.5 py-1 text-xs text-suave underline-offset-4 transition-colors hover:text-texto hover:underline"
            >
              {t("Pular tutorial", "Skip tutorial")}
            </button>
          )}
        </div>
        <div className="flex gap-1" aria-hidden>
          {passos.map((p, i) => (
            <span
              key={p.alvo}
              className={`h-1 flex-1 rounded-full transition-colors duration-300 ${
                i < indice ? "bg-destaque/45" : i === indice ? "bg-destaque" : "bg-bloco-alto"
              }`}
            />
          ))}
        </div>
        <h2 className="pt-1 text-lg font-bold">{passo.titulo}</h2>
        <p className="text-sm leading-relaxed text-suave">{passo.texto}</p>
        <div className="flex items-center justify-end gap-3 pt-1">
          <div className="flex gap-2">
            {indice > 0 && (
              <button
                type="button"
                onClick={voltar}
                className="cursor-pointer rounded-[14px] px-3 py-2 text-sm text-suave transition-colors hover:bg-bloco-alto hover:text-texto"
              >
                {t("Voltar", "Back")}
              </button>
            )}
            <button
              type="button"
              onClick={avancar}
              className="group/botao relative cursor-pointer overflow-hidden rounded-[14px] bg-destaque px-4 py-2 text-sm font-semibold text-fundo active:translate-y-px"
            >
              <LuzBotao forte />
              {ultimo ? t("Concluir", "Finish") : t("Próximo", "Next")}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
