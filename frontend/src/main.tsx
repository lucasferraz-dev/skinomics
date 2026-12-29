// Archivo com o eixo de largura (wdth), usado pelos títulos largos.
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/cinzel";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./index.css";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Analytics } from "@vercel/analytics/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Outlet, RouterProvider } from "react-router";

import { MensagemErro } from "./componentes/Basicos";
import { t, useIdioma } from "./lib/idioma";
import { useSeoDaRota } from "./lib/seo";
import { Terminal } from "./componentes/Terminal";
import { DetalheItem } from "./paginas/DetalheItem";
import { Entrar } from "./paginas/Entrar";
import { ExplorarItens } from "./paginas/ExplorarItens";
import { Inicio } from "./paginas/inicio/Inicio";
import { Alertas } from "./paginas/Alertas";
import { MinhaLista } from "./paginas/MinhaLista";
import { Movimentos } from "./paginas/Movimentos";
import { Oportunidades } from "./paginas/Oportunidades";
import { Placar } from "./paginas/Placar";

const clienteDeConsultas = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, retry: 1, refetchOnWindowFocus: false } },
});

function PaginaNaoEncontrada() {
  useIdioma();
  return <MensagemErro titulo={t("Página não encontrada.", "Page not found.")} />;
}

/** Raiz de todas as rotas: só mantém o título e as etiquetas de SEO da página em dia. */
function Raiz() {
  useSeoDaRota();
  return <Outlet />;
}

const rotas = createBrowserRouter([
  {
    element: <Raiz />,
    children: [
      { path: "/", element: <Inicio /> },
      { path: "/entrar", element: <Entrar /> },
      {
        element: <Terminal />,
        children: [
          { path: "itens", element: <ExplorarItens /> },
          { path: "itens/:id", element: <DetalheItem /> },
          { path: "minha-lista", element: <MinhaLista /> },
          { path: "alertas", element: <Alertas /> },
          { path: "oportunidades", element: <Oportunidades /> },
          { path: "placar", element: <Placar /> },
          { path: "movimentos", element: <Movimentos /> },
          { path: "*", element: <PaginaNaoEncontrada /> },
        ],
      },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={clienteDeConsultas}>
      <RouterProvider router={rotas} />
      {/* Vercel Web Analytics: conta visitas e páginas vistas, sem cookies. Só envia dados em produção. */}
      <Analytics />
    </QueryClientProvider>
  </StrictMode>,
);
