import { useEffect } from "react";
import { useLocation } from "react-router";

import { useItem } from "../api/itens";
import { formatarData, formatarPreco } from "./formato";
import { t, useIdioma } from "./idioma";
import dados from "./seo.json";

/**
 * Título, descrição e etiquetas de compartilhamento (Open Graph, Twitter) de cada rota. Os textos ficam
 * em seo.json, que o scripts/prerender.mjs também lê para gravar o HTML de cada página no build; aqui
 * eles são trocados a cada mudança de rota e de idioma.
 */
type ChaveRota = keyof typeof dados.rotas;

export const SITE = dados.site;
export const IMAGEM_PADRAO = `${dados.site}${dados.imagem}`;

const ITEM = /^\/itens\/(\d+)\/?$/;

/** Qual entrada do seo.json vale para o caminho; `null` na página de um item. */
export function chaveDaRota(pathname: string): ChaveRota | null {
  if (ITEM.test(pathname)) return null;
  const limpo = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return limpo in dados.rotas && limpo !== "404" ? (limpo as ChaveRota) : "404";
}

type Meta = { titulo: string; descricao: string; caminho: string; imagem?: string | null; cartaoGrande?: boolean; noindex?: boolean };

function etiqueta(atributo: "name" | "property", nome: string, conteudo: string | null) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${atributo}="${nome}"]`);
  if (conteudo === null) return el?.remove();
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(atributo, nome);
    document.head.appendChild(el);
  }
  el.content = conteudo;
}

function aplicar({ titulo, descricao, caminho, imagem, cartaoGrande = true, noindex = false }: Meta) {
  const url = `${SITE}${caminho === "/" ? "/" : caminho.replace(/\/+$/, "")}`;
  document.title = titulo;
  etiqueta("name", "description", descricao);
  let canonico = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonico) {
    canonico = document.createElement("link");
    canonico.rel = "canonical";
    document.head.appendChild(canonico);
  }
  canonico.href = url;
  etiqueta("property", "og:title", titulo);
  etiqueta("property", "og:description", descricao);
  etiqueta("property", "og:url", url);
  etiqueta("property", "og:image", imagem || IMAGEM_PADRAO);
  etiqueta("name", "twitter:card", cartaoGrande && !imagem ? "summary_large_image" : "summary");
  etiqueta("name", "robots", noindex ? "noindex" : null);
}

/** Mantém título e etiquetas da página em dia com a rota e o idioma. Fica na raiz das rotas. */
export function useSeoDaRota() {
  const { pathname } = useLocation();
  const idioma = useIdioma();
  const idItem = Number(ITEM.exec(pathname)?.[1] ?? 0);
  // Mesma consulta da página do item (mesma chave no cache): não faz pedido a mais.
  const { data: item } = useItem(idItem, idItem > 0);
  const chave = chaveDaRota(pathname);

  useEffect(() => {
    if (chave) {
      const textos = dados.rotas[chave][idioma];
      aplicar({ ...textos, caminho: pathname, noindex: chave === "404" });
      return;
    }
    if (!item) return; // fica o que o HTML pré-gerado do item trouxe até o item chegar
    const preco =
      item.preco_atual != null && item.data_preco
        ? t(
            `${item.nome} custa ${formatarPreco(item.preco_atual)} no Mercado da Steam (${formatarData(item.data_preco)}). `,
            `${item.nome} costs ${formatarPreco(item.preco_atual)} on the Steam Market (${formatarData(item.data_preco)}). `,
          )
        : "";
    aplicar({
      titulo: t(`${item.nome} | Preço, histórico e previsão | Skinomics`, `${item.nome} | Price, history and forecast | Skinomics`),
      descricao: preco + t("Veja o histórico de preço e a previsão do Skinomics.", "See the price history and the Skinomics forecast."),
      caminho: pathname,
      imagem: item.icon_url,
    });
  }, [chave, idioma, item, pathname]);
}
