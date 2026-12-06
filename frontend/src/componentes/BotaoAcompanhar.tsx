import { t } from "../lib/idioma";
import { Link } from "react-router";

import { useUsuario } from "../api/auth";
import { ErroApi } from "../api/cliente";
import { useAlternarAcompanhamento, useMinhaLista } from "../api/minhaLista";

const base =
  "inline-flex cursor-pointer items-center gap-2 py-2 text-sm whitespace-nowrap transition-colors disabled:opacity-60";

function IconeMarcador({ cheio }: { cheio: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill={cheio ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden>
      <path d="M6 3h12v18l-6-4-6 4z" />
    </svg>
  );
}

/** Põe ou tira o item da "Minha lista". Sem login, leva para a tela de entrar. */
export function BotaoAcompanhar({ itemId }: { itemId: number }) {
  const { data: usuario, isPending: carregandoUsuario } = useUsuario();
  const lista = useMinhaLista();
  const alternar = useAlternarAcompanhamento();

  if (carregandoUsuario) return null;
  if (!usuario) {
    return (
      <Link to="/entrar" className={`${base} text-suave hover:text-texto`}>
        <IconeMarcador cheio={false} />
        {t("Acompanhar", "Follow")}
      </Link>
    );
  }

  // Enquanto o pedido não volta, o botão já mostra o estado novo.
  const acompanhando = alternar.isPending ? alternar.variables.acompanhar : Boolean(lista.data?.some((item) => item.id === itemId));
  const listaCheia = alternar.error instanceof ErroApi && alternar.error.status === 409;

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        aria-pressed={acompanhando}
        disabled={lista.isPending || alternar.isPending}
        onClick={() => alternar.mutate({ itemId, acompanhar: !acompanhando })}
        className={`${base} ${
          acompanhando
            ? "font-medium text-destaque"
            : "text-suave enabled:hover:text-texto"
        }`}
      >
        <IconeMarcador cheio={acompanhando} />
        {acompanhando ? t("Acompanhando", "Following") : t("Acompanhar", "Follow")}
      </button>
      {alternar.isError && (
        <span role="alert" className="text-xs text-queda">
          {listaCheia ? t("Sua lista está cheia.", "Your list is full.") : t("Não deu certo. Tente de novo.", "That didn't work. Try again.")}
        </span>
      )}
    </div>
  );
}
