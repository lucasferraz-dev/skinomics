import { Outlet } from "react-router";

import { useIdioma } from "../lib/idioma";
import { Cabecalho } from "./Cabecalho";
import { MenuAnalise } from "./MenuAnalise";

export function Terminal() {
  // Os botões do header (idioma, tutorial) têm textos traduzidos.
  useIdioma();
  return (
    <div className="flex min-h-dvh flex-col">
      <Cabecalho />

      {/* Menu e página lado a lado; o menu é um bloco que fica parado ao rolar. */}
      <div className="flex flex-1 flex-col gap-4 px-3 pb-6 sm:px-6 md:flex-row md:gap-5 lg:px-10">
        <MenuAnalise />

        <main className="min-w-0 flex-1 py-1 md:py-2">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
