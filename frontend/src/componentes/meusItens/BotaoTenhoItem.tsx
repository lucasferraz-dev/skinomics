import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router";

import { useUsuario } from "../../api/auth";
import { useMeusItens } from "../../api/meusItens";
import { formatarInteiro } from "../../lib/formato";
import { t } from "../../lib/idioma";
import { LuzBotao, Rotulo } from "../Basicos";
import { FormPosicao } from "./FormPosicao";

export function IconeMochila({ tamanho = 15 }: { tamanho?: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 8h16v12H4zM8 8V6a4 4 0 0 1 8 0v2M4 13h16" />
    </svg>
  );
}

const base =
  "group/botao relative inline-flex cursor-pointer items-center gap-2 overflow-hidden rounded-2xl border bg-bloco-alto px-4 py-2.5 text-sm whitespace-nowrap transition-colors active:translate-y-px";
const MARGEM = 16;

/** Botão "Tenho este item" do detalhe do item: registra a compra num balão, sem sair da página. */
export function BotaoTenhoItem({ itemId }: { itemId: number }) {
  const { data: usuario, isPending } = useUsuario();
  const meus = useMeusItens();
  const [aberto, setAberto] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const [recuo, setRecuo] = useState(0);
  const caixa = useRef<HTMLDivElement>(null);
  const balao = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);

  // O botão cai em lugares diferentes conforme a largura; o balão recua para não passar da tela.
  useLayoutEffect(() => {
    if (!aberto || !caixa.current || !balao.current) return;
    const sobra = document.documentElement.clientWidth - MARGEM - balao.current.offsetWidth - caixa.current.getBoundingClientRect().left;
    setRecuo(Math.min(0, sobra));
  }, [aberto]);

  useEffect(() => {
    if (!aberto) return;
    const fora = (evento: PointerEvent) => {
      if (caixa.current && !caixa.current.contains(evento.target as Node)) setAberto(false);
    };
    const tecla = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape") return;
      setAberto(false);
      botao.current?.focus();
    };
    document.addEventListener("pointerdown", fora);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("pointerdown", fora);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);

  if (isPending) return null;
  if (!usuario) {
    return (
      <Link to="/entrar" className={`${base} border-bloco-borda text-suave hover:text-texto`}>
        <LuzBotao />
        <IconeMochila />
        {t("Tenho este item", "I own this item")}
      </Link>
    );
  }

  const unidades = (meus.data?.posicoes ?? []).filter((posicao) => posicao.item.id === itemId).reduce((soma, posicao) => soma + posicao.quantidade, 0);

  return (
    <div ref={caixa} className="relative">
      <button
        ref={botao}
        type="button"
        aria-expanded={aberto}
        onClick={() => {
          setAberto(!aberto);
          setSalvo(false);
        }}
        className={`${base} ${unidades ? "border-destaque/50 text-destaque" : "border-bloco-borda text-suave hover:text-texto"}`}
      >
        <LuzBotao />
        <IconeMochila />
        {unidades ? t(`Tenho ${formatarInteiro(unidades)}`, `I own ${formatarInteiro(unidades)}`) : t("Tenho este item", "I own this item")}
      </button>
      {aberto && (
        <div
          ref={balao}
          style={{ left: recuo }}
          className="bloco absolute top-full z-30 mt-2 w-[min(22rem,calc(100vw-2rem))] shadow-[0_18px_50px_rgba(0,0,0,0.6)] transition-[opacity,translate] duration-200 starting:translate-y-1 starting:opacity-0"
        >
          <div className="flex h-12 items-center justify-between px-5">
            <Rotulo destaque>{t("Nova compra", "New purchase")}</Rotulo>
            <span className="text-destaque"><IconeMochila /></span>
          </div>
          <div className="px-5 pb-5">
            {salvo ? (
              <div className="space-y-3 text-center">
                <p role="status" className="text-sm">{t("Compra guardada.", "Purchase saved.")}</p>
                <div className="flex justify-center gap-4 text-sm">
                  <button type="button" className="cursor-pointer text-suave hover:text-texto" onClick={() => setSalvo(false)}>
                    {t("Adicionar outra", "Add another")}
                  </button>
                  <Link to="/meus-itens" className="text-destaque hover:underline">{t("Ver meus itens →", "See my items →")}</Link>
                </div>
              </div>
            ) : (
              <FormPosicao itemId={itemId} aoSalvar={() => setSalvo(true)} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
