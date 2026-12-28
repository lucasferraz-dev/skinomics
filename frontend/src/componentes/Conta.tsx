import { t } from "../lib/idioma";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";

import { type UsuarioAtual, useSair, useUsuario } from "../api/auth";
import { LuzBotao } from "./Basicos";
import { IconeConta } from "./IconesAnimados";

export function nomeDoUsuario(usuario: UsuarioAtual) {
  return usuario.nome ?? t("Conta Steam", "Steam account");
}

export function AvatarSteam({ usuario, tamanho = 28, redondo = false }: { usuario: UsuarioAtual; tamanho?: number; redondo?: boolean }) {
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden border border-bloco-borda bg-bloco-alto ${redondo ? "rounded-full" : "rounded-xl"}`}
      style={{ width: tamanho, height: tamanho }}
    >
      {usuario.avatar_url ? (
        <img src={usuario.avatar_url} alt="" className="size-full object-cover" />
      ) : (
        <span className="font-mono text-[11px] text-suave">{nomeDoUsuario(usuario).slice(0, 2).toUpperCase()}</span>
      )}
    </span>
  );
}

/** Canto do cabeçalho: quem está logado (com menu) ou o convite para entrar. */
export function MenuConta({ redondo = false }: { redondo?: boolean }) {
  const { data: usuario, isPending } = useUsuario();

  if (isPending) {
    return <span className={`block animate-pulse bg-bloco-alto ${redondo ? "size-8 rounded-full" : "size-7 rounded-xl"}`} aria-hidden />;
  }
  if (!usuario && redondo) {
    return (
      <Link
        to="/entrar"
        aria-label={t("Entrar com a Steam", "Sign in with Steam")}
        title={t("Entrar", "Sign in")}
        className="grid size-8 place-items-center rounded-full text-destaque transition-colors duration-300 hover:bg-bloco-alto hover:text-texto"
      >
        <IconeConta />
      </Link>
    );
  }
  if (!usuario) {
    return (
      <Link
        to="/entrar"
        className="group/botao relative overflow-hidden rounded-2xl bg-destaque px-4 py-1.5 text-sm font-semibold text-fundo active:translate-y-px"
      >
        <LuzBotao forte />
        {t("Entrar", "Sign in")}
      </Link>
    );
  }
  return <MenuUsuario usuario={usuario} redondo={redondo} />;
}

function MenuUsuario({ usuario, redondo }: { usuario: UsuarioAtual; redondo: boolean }) {
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const sair = useSair();

  useEffect(() => {
    if (!aberto) return;
    const fecharFora = (evento: MouseEvent) => {
      if (!raiz.current?.contains(evento.target as Node)) setAberto(false);
    };
    const fecharEsc = (evento: KeyboardEvent) => evento.key === "Escape" && setAberto(false);
    document.addEventListener("mousedown", fecharFora);
    document.addEventListener("keydown", fecharEsc);
    return () => {
      document.removeEventListener("mousedown", fecharFora);
      document.removeEventListener("keydown", fecharEsc);
    };
  }, [aberto]);

  const opcao = "block w-full cursor-pointer rounded-xl px-3 py-2.5 text-left text-sm transition-colors hover:bg-bloco-alto";

  return (
    <div ref={raiz} className="relative">
      <button
        type="button"
        onClick={() => setAberto(!aberto)}
        aria-expanded={aberto}
        aria-haspopup="menu"
        title={redondo ? nomeDoUsuario(usuario) : undefined}
        className={redondo
          ? "grid size-8 cursor-pointer place-items-center rounded-full transition-colors duration-300 hover:bg-bloco-alto hover:text-texto"
          : "flex cursor-pointer items-center gap-2.5 rounded-2xl py-1 pr-2.5 pl-1 transition-colors hover:bg-bloco-alto"}
      >
        <AvatarSteam usuario={usuario} tamanho={redondo ? 24 : 28} redondo={redondo} />
        {!redondo && <span className="hidden max-w-40 truncate text-sm sm:block">{nomeDoUsuario(usuario)}</span>}
        {!redondo && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-apagado" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>}
      </button>

      {aberto && (
        <div role="menu" className="absolute right-0 z-20 mt-2 w-64 rounded-vitrine border border-bloco-borda bg-bloco p-1.5 shadow-2xl shadow-black/50 transition-[opacity,translate] duration-200 starting:-translate-y-1 starting:opacity-0">
          <div className="flex items-center gap-3 rounded-xl bg-bloco-alto px-3 py-3">
            <AvatarSteam usuario={usuario} tamanho={36} redondo={redondo} />
            <div className="min-w-0">
            <p className="truncate text-sm">{nomeDoUsuario(usuario)}</p>
            <p className="mt-0.5 font-mono text-[11px] text-apagado">{usuario.steam_id}</p>
            </div>
          </div>
          <div className="pt-1.5">
            <a
              role="menuitem"
              href={`https://steamcommunity.com/profiles/${usuario.steam_id}`}
              target="_blank"
              rel="noreferrer"
              className={`${opcao} text-suave hover:text-texto`}
            >
              {t("Perfil na Steam", "Steam profile")} <span aria-hidden>↗</span>
            </a>
            <button
              role="menuitem"
              type="button"
              onClick={() => sair.mutate()}
              disabled={sair.isPending}
              className={`${opcao} text-queda disabled:opacity-50`}
            >
              {sair.isPending ? t("Saindo…", "Signing out…") : t("Sair", "Sign out")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
