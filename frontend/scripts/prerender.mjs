// Gera depois do `vite build` o que o Google precisa para achar o site:
// uma página HTML pronta por item (dist/itens/<id>/index.html), a lista de itens,
// sitemap.xml e robots.txt. O React assume a página normalmente quando carrega.
// Se a API ou o câmbio falharem, segue sem eles: o deploy nunca quebra por causa disso.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const SITE = (process.env.SKINOMICS_SITE_URL ?? "https://skinomics.ferrazdeveloper.com").replace(/\/$/, "");
const API = (process.env.SKINOMICS_API_URL ?? "https://skinomics-api.onrender.com").replace(/\/$/, "");
const DIST = new URL("../dist/", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const JOGOS = { 730: "CS2", 440: "TF2" };
const hoje = new Date().toISOString().slice(0, 10);

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const usd = (v) => `US$ ${v.toFixed(v < 1 ? 4 : 2)}`;
const usdPt = (v) => usd(v).replace(".", ",");
const brl = (v) => `R$ ${v.toFixed(2).replace(".", ",")}`;
const pct = (v) => `${v >= 0 ? "+" : ""}${(v * 100).toFixed(1)}%`;
const pctPt = (v) => pct(v).replace(".", ",");

async function json(url, tentativas = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(90_000) });
      if (!r.ok) throw new Error(`${r.status} em ${url}`);
      return await r.json();
    } catch (e) {
      if (i >= tentativas) throw e;
      await new Promise((ok) => setTimeout(ok, 5000 * i)); // o Render Free pode estar acordando
    }
  }
}

async function buscarItens() {
  const itens = [];
  for (let pagina = 1; ; pagina++) {
    const r = await json(`${API}/itens?por_pagina=100&pagina=${pagina}`);
    itens.push(...r.itens);
    if (itens.length >= r.total || r.itens.length === 0) return itens;
  }
}

async function comLimite(lista, limite, fn) {
  const fila = [...lista];
  await Promise.all(
    Array.from({ length: limite }, async () => {
      while (fila.length) await fn(fila.shift());
    }),
  );
}

function blocoSeo({ titulo, descricao, url, imagem }) {
  return [
    "<!--seo-->",
    `<title>${esc(titulo)}</title>`,
    `<meta name="description" content="${esc(descricao)}" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
    `<meta property="og:title" content="${esc(titulo)}" />`,
    `<meta property="og:description" content="${esc(descricao)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta property="og:type" content="website" />`,
    imagem ? `<meta property="og:image" content="${esc(imagem)}" />` : "",
    `<meta name="twitter:card" content="summary" />`,
    "<!--/seo-->",
  ]
    .filter(Boolean)
    .join("\n    ");
}

// Conteúdo estático dentro do #root: o Google lê sem rodar o JS; o React troca ao montar.
const estiloConteudo =
  "max-width:720px;margin:48px auto;padding:0 16px;font-family:system-ui,sans-serif;color:#e8e6e3;line-height:1.6";

function montar(base, seo, corpo) {
  return base
    .replace(/<!--seo-->[\s\S]*?<!--\/seo-->/, seo)
    .replace('<div id="root"></div>', `<div id="root"><main style="${estiloConteudo}">${corpo}</main></div>`);
}

// Mesma regra de src/lib/venda.ts (este script roda em node puro, sem TypeScript).
function semVendaRecente(item) {
  if (!item.data_preco) return false;
  if (!item.data_ultima_venda) return true;
  return (Date.parse(item.data_preco) - Date.parse(item.data_ultima_venda)) / 86_400_000 > 30;
}

function textoItem(item, prev, cambio) {
  const jogo = JOGOS[item.appid] ?? "Steam";
  const preco = item.preco_atual;
  const partes = { en: [], pt: [] };
  const parado = preco != null && semVendaRecente(item);
  if (parado) {
    // Item sem venda: o preço é o da última venda repetido, então não dá para dizer "custa".
    const desde = item.data_ultima_venda;
    partes.en.push(
      desde
        ? `${item.nome} hasn't sold on the Steam Community Market since ${desde}; the last sale was ${usd(preco)}.`
        : `${item.nome} has no recorded sale on the Steam Community Market.`,
    );
    partes.pt.push(
      desde
        ? `${item.nome} não tem venda no Mercado da Steam desde ${desde}; a última foi por ${usdPt(preco)}.`
        : `${item.nome} não tem venda registrada no Mercado da Steam.`,
    );
  } else if (preco != null) {
    partes.en.push(`${item.nome} costs ${usd(preco)} on the Steam Community Market (${item.data_preco}).`);
    partes.pt.push(
      `${item.nome} custa ${usdPt(preco)} no Mercado da Steam${cambio ? ` (≈ ${brl(preco * cambio)})` : ""}, em ${item.data_preco}.`,
    );
  }
  if (item.variacao_7d != null && !parado) {
    partes.en.push(`Last 7 days: ${pct(item.variacao_7d)}.`);
    partes.pt.push(`Nos últimos 7 dias: ${pctPt(item.variacao_7d)}.`);
  }
  if (prev?.disponivel && prev.intervalo_inferior != null) {
    const nivel = Math.round((prev.nivel_confianca ?? 0.8) * 100);
    const [baixo, alto] = [prev.intervalo_inferior, prev.intervalo_superior];
    partes.en.push(`Skinomics expects ${usd(baixo)} to ${usd(alto)} in ${prev.horizonte} days (${nivel}% range).`);
    partes.pt.push(`O Skinomics espera entre ${usdPt(baixo)} e ${usdPt(alto)} em ${prev.horizonte} dias (faixa de ${nivel}%).`);
  }
  return { jogo, en: partes.en.join(" "), pt: partes.pt.join(" ") };
}

async function main() {
  const base = await readFile(join(DIST, "index.html"), "utf8");
  const urls = [`${SITE}/`, `${SITE}/itens`, `${SITE}/oportunidades`];

  await writeFile(
    join(DIST, "robots.txt"),
    `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /minha-lista\nDisallow: /alertas\nDisallow: /entrar\n\nSitemap: ${SITE}/sitemap.xml\n`,
  );

  let itens = [];
  try {
    itens = await buscarItens();
  } catch (e) {
    console.warn(`[prerender] API indisponível, seguindo só com sitemap básico: ${e.message}`);
  }

  let cambio = null;
  try {
    cambio = Number((await json("https://economia.awesomeapi.com.br/json/last/USD-BRL", 2)).USDBRL.bid) || null;
  } catch (e) {
    console.warn(`[prerender] sem câmbio USD-BRL: ${e.message}`);
  }

  const gerados = [];
  await comLimite(itens, 6, async (item) => {
    let prev = null;
    try {
      prev = await json(`${API}/itens/${item.id}/previsao`, 2);
    } catch {
      /* página sai sem previsão */
    }
    const t = textoItem(item, prev, cambio);
    const url = `${SITE}/itens/${item.id}`;
    const titulo = `${item.nome}: price, history and forecast (${t.jogo}) | Skinomics`;
    const corpo = [
      `<h1>${esc(item.nome)}</h1>`,
      `<p>${esc(t.en)}</p>`,
      `<p lang="pt-BR">${esc(t.pt)}</p>`,
      item.icon_url ? `<img src="${esc(item.icon_url)}" alt="${esc(item.nome)}" width="256" height="192" />` : "",
      `<p><a href="/itens" style="color:#c6f36b">All items / Todos os itens</a></p>`,
    ].join("");
    const html = montar(base, blocoSeo({ titulo, descricao: t.en || titulo, url, imagem: item.icon_url }), corpo);
    await mkdir(join(DIST, "itens", String(item.id)), { recursive: true });
    await writeFile(join(DIST, "itens", String(item.id), "index.html"), html);
    gerados.push(item);
    urls.push(url);
  });

  if (gerados.length) {
    gerados.sort((a, b) => a.nome.localeCompare(b.nome));
    const lista = gerados
      .map((i) => `<li><a href="/itens/${i.id}" style="color:#c6f36b">${esc(i.nome)}</a>${i.preco_atual != null ? ` ${usd(i.preco_atual)}` : ""}</li>`)
      .join("");
    const titulo = "CS2 and TF2 items: prices and forecasts | Skinomics";
    const html = montar(
      base,
      blocoSeo({ titulo, descricao: `Steam Market prices, history and 7-day forecasts for ${gerados.length} CS2 and TF2 items.`, url: `${SITE}/itens` }),
      `<h1>Items / Itens</h1><ul>${lista}</ul>`,
    );
    await mkdir(join(DIST, "itens"), { recursive: true });
    await writeFile(join(DIST, "itens", "index.html"), html);
  }

  const sitemap =
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    urls.map((u) => `  <url><loc>${esc(u)}</loc><lastmod>${hoje}</lastmod></url>`).join("\n") +
    `\n</urlset>\n`;
  await writeFile(join(DIST, "sitemap.xml"), sitemap);
  console.log(`[prerender] ${gerados.length} páginas de item, ${urls.length} URLs no sitemap, câmbio ${cambio ?? "indisponível"}`);
}

main().catch((e) => {
  console.warn(`[prerender] falhou, deploy segue sem SEO: ${e.message}`);
});
