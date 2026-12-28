import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";

import { type FiltrosItens, type ItemResumo, type PontoHistorico, useCatalogo, useHistorico, useItens, usePrevisoes } from "../api/itens";
import { Carregando, MensagemErro, Rotulo, Variacao } from "../componentes/Basicos";
import { CardItem, CardItemCarregando } from "../componentes/CardItem";
import { ChaveirosDoItem } from "../componentes/chaveiro/Chaveiro";
import { IconeTema } from "../componentes/chaveiro/IconeTema";
import { categoriaDoItem, nomeDaCategoria, nomeDoTema, type TemaChaveiro } from "../componentes/chaveiro/temas";
import { analiseDoExplorar } from "../componentes/mascote/analise";
import { MascotesFixos } from "../componentes/mascote/MascotesFixos";
import { Sparkline } from "../componentes/Sparkline";
import { VitrineRaridade } from "../componentes/Vitrine";
import { corDaRaridade } from "../lib/raridade";
import { t, useIdioma } from "../lib/idioma";
import { diasAntes, formatarData, formatarInteiro, formatarPreco, formatarVariacao } from "../lib/formato";
import { JOGOS, jogoDoItem } from "../lib/jogos";
import { sinalDoModelo } from "../lib/sinal";
import { TerminaisDestaque, useDestaquesDaSemana } from "./inicio/Destaques";
import { Medalha, type TipoMedalha } from "./inicio/Medalha";
import { Abas, CabecalhoSecao } from "./inicio/ui";

type Ordenacao = NonNullable<FiltrosItens["ordenar"]>;
type Direcao = NonNullable<FiltrosItens["direcao"]>;
type Visao = "grade" | "lista";

const POR_PAGINA = 24;

const FAIXAS = {
  centavos: { rotulo: () => t("Até US$ 0,10", "Up to US$ 0.10"), max: 0.1 },
  "ate-1": { rotulo: () => t("US$ 0,10 a 1", "US$ 0.10 to 1"), min: 0.1, max: 1 },
  "ate-10": { rotulo: () => t("US$ 1 a 10", "US$ 1 to 10"), min: 1, max: 10 },
  "acima-10": { rotulo: () => t("Acima de US$ 10", "Over US$ 10"), min: 10 },
} satisfies Record<string, { rotulo: () => string; min?: number; max?: number }>;
type Faixa = keyof typeof FAIXAS;

const ORDENS: { chave: string; rotulo: () => string; ordenar: Ordenacao; direcao: Direcao }[] = [
  { chave: "negociados", rotulo: () => t("Mais negociados", "Most traded"), ordenar: "volume_7d", direcao: "desc" },
  { chave: "altas", rotulo: () => t("Maiores altas", "Top gainers"), ordenar: "variacao_7d", direcao: "desc" },
  { chave: "quedas", rotulo: () => t("Maiores quedas", "Top losers"), ordenar: "variacao_7d", direcao: "asc" },
  { chave: "barato", rotulo: () => t("Menor preço", "Lowest price"), ordenar: "preco", direcao: "asc" },
  { chave: "caro", rotulo: () => t("Maior preço", "Highest price"), ordenar: "preco", direcao: "desc" },
  { chave: "az", rotulo: () => "A–Z", ordenar: "nome", direcao: "asc" },
];

type Filtros = {
  busca?: string;
  /** appid do jogo escolhido (440 TF2, 730 CS2); sem ele, todos. */
  jogo?: number;
  categoria?: string;
  faixa?: Faixa;
  ordenar: Ordenacao;
  direcao: Direcao;
  pagina: number;
  visao: Visao;
};
type Mudancas = Partial<Record<"busca" | "jogo" | "categoria" | "faixa" | "ordenar" | "direcao" | "pagina" | "visao", string>>;

/** Os filtros moram na URL: dá para compartilhar o link e o "voltar" do navegador funciona. */
function useFiltrosDaUrl() {
  const [parametros, setParametros] = useSearchParams();
  const faixa = parametros.get("faixa");
  // Na URL vai a sigla do jogo (?jogo=cs2), mais legível que o appid.
  const sigla = parametros.get("jogo")?.toUpperCase();
  const jogo = Object.entries(JOGOS).find(([, dados]) => dados.sigla === sigla)?.[0];
  const filtros: Filtros = {
    busca: parametros.get("busca") ?? undefined,
    jogo: jogo ? Number(jogo) : undefined,
    categoria: parametros.get("categoria") ?? undefined,
    faixa: faixa && faixa in FAIXAS ? (faixa as Faixa) : undefined,
    ordenar: (parametros.get("ordenar") as Ordenacao | null) ?? "volume_7d",
    direcao: (parametros.get("direcao") as Direcao | null) ?? "desc",
    pagina: Math.max(1, Number(parametros.get("pagina") ?? 1) || 1),
    visao: parametros.get("visao") === "lista" ? "lista" : "grade",
  };

  function atualizar(mudancas: Mudancas) {
    setParametros(
      (atual) => {
        const novo = new URLSearchParams(atual);
        for (const [nome, valor] of Object.entries(mudancas)) {
          if (valor) novo.set(nome, valor);
          else novo.delete(nome);
        }
        // Mudar filtro ou ordem volta para a primeira página; trocar grade/lista, não.
        if (!("pagina" in mudancas) && !("visao" in mudancas)) novo.delete("pagina");
        return novo;
      },
      { replace: true },
    );
  }

  return { filtros, atualizar };
}

/**
 * Busca, faixa de preço, ordem e página vão para a API. A categoria não existe na API (sai do nome do
 * item): com ela, pede o catálogo filtrado inteiro (todas as páginas) e filtra e pagina aqui.
 */
function useResultado(filtros: Filtros) {
  const faixa = filtros.faixa ? FAIXAS[filtros.faixa] : undefined;
  const base: FiltrosItens = {
    busca: filtros.busca,
    appid: filtros.jogo,
    ordenar: filtros.ordenar,
    direcao: filtros.direcao,
    preco_min: faixa && "min" in faixa ? faixa.min : undefined,
    preco_max: faixa && "max" in faixa ? faixa.max : undefined,
  };
  const pagina = useItens({ ...base, pagina: filtros.pagina, por_pagina: POR_PAGINA });
  const catalogo = useCatalogo(base, Boolean(filtros.categoria));
  if (!filtros.categoria) {
    const { data } = pagina;
    return { ...pagina, itens: data?.itens, total: data?.total, pagina: data?.pagina ?? filtros.pagina };
  }
  const { data } = catalogo;
  if (!data) return { ...catalogo, itens: undefined, total: undefined, pagina: filtros.pagina };
  const daCategoria = data.itens.filter((item) => categoriaDoItem(item)?.nome === filtros.categoria);
  const inicio = (filtros.pagina - 1) * POR_PAGINA;
  return {
    ...catalogo,
    itens: daCategoria.slice(inicio, inicio + POR_PAGINA),
    total: daCategoria.length,
    pagina: filtros.pagina,
  };
}

export function ExplorarItens() {
  useIdioma(); // os terminais de destaque têm textos traduzidos
  const { filtros, atualizar } = useFiltrosDaUrl();
  const { itens, total, pagina, isPending, isError, isPlaceholderData } = useResultado(filtros);
  const { itens: catalogo, medalhas } = useDestaquesDaSemana();
  const filtrando = Boolean(filtros.busca || filtros.jogo || filtros.categoria || filtros.faixa);
  // Muda a cada "Limpar filtros", para o campo de busca recomeçar vazio (sem remontar a cada tecla).
  const [limpezas, setLimpezas] = useState(0);
  // As mesmas previsões que os cards pedem (cache dividido): os mascotes contam touros e ursos da página.
  const previsoes = usePrevisoes((itens ?? []).map((item) => item.id));
  const sinais = (itens ?? []).flatMap((item, i) => {
    const previsao = previsoes[i]?.data;
    return previsao ? [sinalDoModelo(previsao, item.volume_7d, item.data_preco)] : [];
  });
  const falas = analiseDoExplorar({ sinais, catalogo, resultado: itens, total, categoria: filtros.categoria, filtrando });
  const limpar = () => {
    atualizar({ busca: "", jogo: "", categoria: "", faixa: "" });
    setLimpezas((n) => n + 1);
  };

  return (
    // pb: o fim da página não fica escondido atrás dos mascotes de plantão no canto.
    <div className="mx-auto max-w-6xl space-y-10 pb-44">
      <CabecalhoSecao nivel={1} titulo={t("Explorar itens", "Explore items")} />

      {/* Sem filtro, a página abre com o que mais se mexeu na semana, como na landing. */}
      {!filtrando && filtros.pagina === 1 && (
        // lg:pb: espaço para os chaveiros dos terminais, que pendem embaixo deles (só aparecem do lg em diante).
        <section data-tv={t("Destaques da semana", "Weekly highlights")} className="space-y-4 max-sm:overflow-x-clip lg:pb-16">
          <Rotulo destaque>{t("Destaques da semana", "Weekly highlights")}</Rotulo>
          <TerminaisDestaque tour="destaques-explorar" />
        </section>
      )}

      <section data-tv={t("Itens", "Items")} className="space-y-4">
        <BarraFiltros
          limpezas={limpezas}
          filtros={filtros}
          atualizar={atualizar}
          catalogo={catalogo}
          total={total}
          filtrando={filtrando}
          aoLimpar={limpar}
        />

        {isPending ? (
          filtros.visao === "grade" ? (
            <GradeItens>
              {Array.from({ length: 8 }, (_, i) => (
                <CardItemCarregando key={i} />
              ))}
            </GradeItens>
          ) : (
            <Carregando texto={t("Carregando itens…", "Loading items…")} />
          )
        ) : isError ? (
          <MensagemErro titulo={t("Não foi possível carregar os itens.", "Couldn't load the items.")} />
        ) : !itens || itens.length === 0 ? (
          <div className="flex flex-col items-center pb-8">
            <MensagemErro titulo={t("Nenhum item encontrado.", "No items found.")} />
            {filtrando && (
              <button type="button" onClick={limpar} className="text-sm text-destaque underline-offset-4 hover:underline">
                {t("Limpar filtros", "Clear filters")}
              </button>
            )}
          </div>
        ) : (
          <div data-tour="resultados" className={`transition-opacity ${isPlaceholderData ? "opacity-60" : ""}`}>
            {filtros.visao === "grade" ? (
              <GradeItens>
                {itens.map((item) => (
                  <CardItem key={item.id} item={item} medalha={medalhas.get(item.id)} />
                ))}
              </GradeItens>
            ) : (
              <TabelaItens itens={itens} filtros={filtros} atualizar={atualizar} medalhas={medalhas} />
            )}
          </div>
        )}

        {total !== undefined && total > POR_PAGINA && (
          <Paginacao pagina={pagina} total={total} aoMudar={(nova) => atualizar({ pagina: String(nova) })} />
        )}
      </section>

      <p className="text-xs text-apagado">
        {t(
          "Preços em US$ do Mercado da Steam. Variação e volume são dos últimos 7 dias.",
          "Prices in US$ from the Steam Market. Change and volume cover the last 7 days.",
        )}
      </p>

      <MascotesFixos falas={falas} />
    </div>
  );
}

function GradeItens({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{children}</div>;
}

function BarraFiltros({
  limpezas,
  filtros,
  atualizar,
  catalogo,
  total,
  filtrando,
  aoLimpar,
}: {
  limpezas: number;
  filtros: Filtros;
  atualizar: (mudancas: Mudancas) => void;
  catalogo: ItemResumo[];
  total: number | undefined;
  filtrando: boolean;
  aoLimpar: () => void;
}) {
  // Os jogos que existem no catálogo, com quantos itens cada um tem.
  const jogos = new Map<number, number>();
  for (const item of catalogo) jogos.set(item.appid, (jogos.get(item.appid) ?? 0) + 1);

  // Só as categorias que existem no catálogo (do jogo escolhido), das mais comuns para as mais raras.
  const contagem = new Map<string, { tema: TemaChaveiro; quantos: number }>();
  for (const item of catalogo) {
    if (filtros.jogo && item.appid !== filtros.jogo) continue;
    const tema = categoriaDoItem(item);
    if (!tema) continue;
    const atual = contagem.get(tema.nome);
    contagem.set(tema.nome, { tema, quantos: (atual?.quantos ?? 0) + 1 });
  }
  const categorias = [...contagem.values()].sort((a, b) => b.quantos - a.quantos);

  const [aberto, setAberto] = useState(false);
  const temaAtivo = categorias.find(({ tema }) => tema.nome === filtros.categoria)?.tema;
  const ordemAtual = ORDENS.find((ordem) => ordem.ordenar === filtros.ordenar && ordem.direcao === filtros.direcao);
  const jogoAtivo = filtros.jogo ? JOGOS[filtros.jogo] : undefined;
  const ativos = [filtros.jogo, filtros.categoria, filtros.faixa].filter(Boolean).length;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3 pb-3">
        <CampoBusca key={limpezas} valorInicial={filtros.busca ?? ""} aoBuscar={(busca) => atualizar({ busca })} />
        <button
          type="button"
          data-tour="filtros"
          onClick={() => setAberto(!aberto)}
          aria-expanded={aberto}
          className={`inline-flex h-11 cursor-pointer items-center gap-2 rounded-2xl border px-4 text-sm transition-colors ${
            aberto || ativos ? "border-destaque/50 bg-destaque-fundo text-destaque" : "border-bloco-borda bg-bloco text-texto hover:border-suave/40"
          }`}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
          {t("Filtros", "Filters")}
          {ativos > 0 && (
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-destaque px-1.5 font-mono text-[11px] leading-none font-semibold text-fundo">
              {ativos}
              <span className="sr-only">{t(" ativos", " active")}</span>
            </span>
          )}
          <span aria-hidden className={`text-[10px] text-suave transition-transform duration-300 ${aberto ? "rotate-180" : ""}`}>▾</span>
        </button>
        <AlternarVisao visao={filtros.visao} aoMudar={(visao) => atualizar({ visao: visao === "grade" ? "" : visao })} />
      </div>

      {/* Abre e fecha deslizando: a linha da grade vai de 0fr a 1fr. */}
      <div className={`grid transition-[grid-template-rows] duration-300 ease-out ${aberto ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className="overflow-hidden">
          <div className="bloco mt-1 mb-2 grid gap-6 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
            <ColunaOpcoes
              rotulo={t("Jogo", "Game")}
              opcoes={[
                { chave: "", rotulo: t("Todos", "All"), quantos: catalogo.length, ativa: !filtros.jogo, aoEscolher: () => atualizar({ jogo: "", categoria: "" }) },
                ...[...jogos.entries()].flatMap(([appid, quantos]) => {
                  const dados = JOGOS[appid];
                  if (!dados) return [];
                  // As categorias mudam de um jogo para o outro: trocar de jogo tira a categoria.
                  return [{ chave: dados.sigla, rotulo: dados.nome, quantos, ativa: filtros.jogo === appid, aoEscolher: () => atualizar({ jogo: dados.sigla.toLowerCase(), categoria: "" }) }];
                }),
              ]}
            />
            <ColunaOpcoes
              rotulo={t("Categoria", "Category")}
              opcoes={[
                { chave: "", rotulo: t("Todas", "All"), ativa: !filtros.categoria, aoEscolher: () => atualizar({ categoria: "" }) },
                ...categorias.map(({ tema, quantos }) => ({
                  chave: tema.nome,
                  rotulo: nomeDoTema(tema.nome),
                  icone: <IconeTema tema={tema} />,
                  quantos,
                  ativa: filtros.categoria === tema.nome,
                  aoEscolher: () => atualizar({ categoria: tema.nome }),
                })),
              ]}
            />
            <ColunaOpcoes
              rotulo={t("Preço", "Price")}
              opcoes={[
                { chave: "", rotulo: t("Qualquer preço", "Any price"), ativa: !filtros.faixa, aoEscolher: () => atualizar({ faixa: "" }) },
                ...(Object.keys(FAIXAS) as Faixa[]).map((chave) => ({
                  chave,
                  rotulo: FAIXAS[chave].rotulo(),
                  ativa: filtros.faixa === chave,
                  aoEscolher: () => atualizar({ faixa: chave }),
                })),
              ]}
            />
            <ColunaOpcoes
              rotulo={t("Ordenar", "Sort")}
              opcoes={ORDENS.map((ordem) => ({
                chave: ordem.chave,
                rotulo: ordem.rotulo(),
                ativa: ordem === ordemAtual,
                aoEscolher: () => atualizar({ ordenar: ordem.ordenar, direcao: ordem.direcao }),
              }))}
            />
          </div>
        </div>
      </div>

      <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2 pt-3">
        <span className="font-mono text-xs text-apagado">{total !== undefined ? t(`${formatarInteiro(total)} itens`, `${formatarInteiro(total)} items`) : " "}</span>
        {jogoAtivo && <EtiquetaFiltro aoTirar={() => atualizar({ jogo: "", categoria: "" })}>{jogoAtivo.nome}</EtiquetaFiltro>}
        {temaAtivo && <EtiquetaFiltro aoTirar={() => atualizar({ categoria: "" })}>{nomeDoTema(temaAtivo.nome)}</EtiquetaFiltro>}
        {filtros.faixa && <EtiquetaFiltro aoTirar={() => atualizar({ faixa: "" })}>{FAIXAS[filtros.faixa].rotulo()}</EtiquetaFiltro>}
        {filtrando && (
          <button type="button" onClick={aoLimpar} className="ml-auto text-xs text-apagado transition-colors hover:text-destaque">
            {t("Limpar filtros", "Clear filters")}
          </button>
        )}
      </div>
    </div>
  );
}

type Opcao = { chave: string; rotulo: string; icone?: ReactNode; quantos?: number; ativa: boolean; aoEscolher: () => void };

/** Um grupo do painel de filtros: lista de opções em texto, a escolhida em verde com ✓. */
function ColunaOpcoes({ rotulo, opcoes }: { rotulo: string; opcoes: Opcao[] }) {
  return (
    <div className="space-y-2">
      <Rotulo>{rotulo}</Rotulo>
      <div className="max-h-64 space-y-0.5 overflow-y-auto pr-1">
        {opcoes.map((opcao) => (
          <button
            key={opcao.chave}
            type="button"
            aria-pressed={opcao.ativa}
            onClick={opcao.aoEscolher}
            className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-bloco-alto ${
              opcao.ativa ? "bg-bloco-alto text-destaque" : "text-suave hover:text-texto"
            }`}
          >
            {opcao.icone}
            <span className="flex-1">{opcao.rotulo}</span>
            {opcao.quantos !== undefined && <span className="font-mono text-[11px] text-apagado">{opcao.quantos}</span>}
            <span aria-hidden className={`w-3 text-xs ${opcao.ativa ? "" : "invisible"}`}>✓</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** Filtro ativo em texto verde, com o × para tirar. */
function EtiquetaFiltro({ aoTirar, children }: { aoTirar: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={aoTirar} title={t("Tirar filtro", "Remove filter")} className="group inline-flex items-center gap-1.5 rounded-full border border-destaque/30 bg-bloco px-3 py-1 text-xs text-destaque transition-colors hover:border-destaque/60">
      <span className="group-hover:line-through">{children}</span>
      <span aria-hidden className="text-apagado group-hover:text-destaque">×</span>
    </button>
  );
}

function AlternarVisao({ visao, aoMudar }: { visao: Visao; aoMudar: (visao: Visao) => void }) {
  const icone = (d: string) => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
  return (
    <Abas
      data-tour="visao"
      className="ml-auto"
      rotulo={t("Modo de exibição", "View mode")}
      valor={visao}
      aoMudar={aoMudar}
      opcoes={[
        { valor: "grade", titulo: t("Grade", "Grid"), rotulo: icone("M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z") },
        { valor: "lista", titulo: t("Lista", "List"), rotulo: icone("M4 6h16M4 12h16M4 18h16") },
      ]}
    />
  );
}

function CampoBusca({ valorInicial, aoBuscar }: { valorInicial: string; aoBuscar: (busca: string) => void }) {
  const [texto, setTexto] = useState(valorInicial);
  const campo = useRef<HTMLInputElement>(null);
  // useEffectEvent: chama sempre o aoBuscar mais recente sem reiniciar a espera a cada render.
  const buscar = useEffectEvent((termo: string) => aoBuscar(termo));

  // Espera a pessoa parar de digitar antes de consultar a API.
  useEffect(() => {
    if (texto === valorInicial) return;
    const espera = setTimeout(() => buscar(texto.trim()), 300);
    return () => clearTimeout(espera);
  }, [texto, valorInicial]);

  // Campo com caixa, como os dos Alertas: borda que acende no foco e um × para limpar.
  return (
    <div
      data-tour="busca"
      className="flex h-11 w-full items-center gap-2 rounded-2xl border border-bloco-borda bg-bloco px-3.5 text-suave transition-colors focus-within:border-destaque/70 focus-within:text-destaque focus-within:ring-2 focus-within:ring-destaque/25 hover:border-suave/40 sm:w-80"
    >
      <label className="flex min-w-0 flex-1 items-center gap-2">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden className="shrink-0">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          ref={campo}
          type="search"
          value={texto}
          onChange={(evento) => setTexto(evento.target.value)}
          onKeyDown={(evento) => evento.key === "Escape" && texto && setTexto("")}
          placeholder={t("Buscar item…", "Search item…")}
          aria-label={t("Buscar item", "Search item")}
          className="w-full bg-transparent text-sm text-texto outline-none placeholder:text-suave [&::-webkit-search-cancel-button]:hidden"
        />
      </label>
      {texto && (
        <button
          type="button"
          onClick={() => {
            setTexto("");
            campo.current?.focus();
          }}
          aria-label={t("Limpar busca", "Clear search")}
          className="-mr-1 grid size-7 shrink-0 cursor-pointer place-items-center rounded-xl text-suave transition-colors hover:bg-bloco-alto hover:text-texto"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      )}
    </div>
  );
}

function TabelaItens({
  itens,
  filtros,
  atualizar,
  medalhas,
}: {
  itens: ItemResumo[];
  filtros: Filtros;
  atualizar: (mudancas: Mudancas) => void;
  medalhas: Map<number, TipoMedalha>;
}) {
  return (
    // A tabela num bloco: no celular ela rola de lado dentro dele, sem empurrar a página.
    <div className="bloco overflow-hidden p-2">
      <div className="overflow-x-auto">
      <table className="w-full min-w-[800px] text-left">
        <thead className="whitespace-nowrap">
          <tr className="border-b border-bloco-borda">
            <Cabecalho rotulo={t("Item", "Item")} coluna="nome" filtros={filtros} atualizar={atualizar} />
            <Cabecalho rotulo={t("Preço", "Price")} coluna="preco" filtros={filtros} atualizar={atualizar} alinharDireita />
            <Cabecalho rotulo={t("Var. 7d", "7d change")} coluna="variacao_7d" filtros={filtros} atualizar={atualizar} alinharDireita />
            <th className="px-4 py-3"><Rotulo>{t("Tendência 30d", "30d trend")}</Rotulo></th>
            <Cabecalho rotulo={t("Volume 7d", "7d volume")} coluna="volume_7d" filtros={filtros} atualizar={atualizar} alinharDireita />
            <th className="w-10" />
          </tr>
        </thead>
        <tbody>
          {itens.map((item) => (
            <LinhaItem key={item.id} item={item} medalha={medalhas.get(item.id)} chaveiros />
          ))}
        </tbody>
      </table>
      </div>
    </div>
  );
}

function Cabecalho({
  rotulo,
  coluna,
  filtros,
  atualizar,
  alinharDireita = false,
}: {
  rotulo: string;
  coluna: Ordenacao;
  filtros: Filtros;
  atualizar: (mudancas: Mudancas) => void;
  alinharDireita?: boolean;
}) {
  const ativa = filtros.ordenar === coluna;
  // Primeiro clique: nome em ordem alfabética, números do maior para o menor.
  const proxima: Direcao = ativa ? (filtros.direcao === "desc" ? "asc" : "desc") : coluna === "nome" ? "asc" : "desc";

  return (
    <th className={`px-4 py-3 ${alinharDireita ? "text-right" : ""}`} aria-sort={ativa ? (filtros.direcao === "asc" ? "ascending" : "descending") : undefined}>
      <button
        type="button"
        onClick={() => atualizar({ ordenar: coluna, direcao: proxima })}
        className={`inline-flex items-center gap-1 ${ativa ? "[&>span]:text-texto" : "hover:[&>span]:text-texto"}`}
      >
        <Rotulo>{rotulo}</Rotulo>
        {ativa && <span className="font-mono text-[11px]">{filtros.direcao === "asc" ? "↑" : "↓"}</span>}
      </button>
    </th>
  );
}

/**
 * Linha da tabela de itens. Com `chaveiros`, mostra os chaveiros mini do item (jogo, tipo, evento);
 * com `medalha`, a medalha do destaque da semana no canto do ícone.
 */
export function LinhaItem({ item, chaveiros = false, medalha }: { item: ItemResumo; chaveiros?: boolean; medalha?: TipoMedalha }) {
  const inicio = item.data_preco ? diasAntes(item.data_preco, 30) : undefined;
  const historico = useHistorico(item.id, inicio, item.data_preco !== null);

  return (
    // A linha inteira é clicável: o link do nome se estende sobre ela (after:absolute).
    <tr className="relative border-b border-bloco-borda transition-colors last:border-0 hover:bg-bloco-alto">
      <td className="relative px-4 py-3">
        {chaveiros && <ChaveirosDoItem item={item} tamanho="mini" direita="0.75rem" className="hidden sm:block" />}
        <div className="flex items-center gap-3">
          <span className="relative shrink-0">
            <VitrineRaridade cor={corDaRaridade(item)} className="size-12 rounded-2xl!">
              {item.icon_url ? (
                <img src={`${item.icon_url}/96fx96f`} alt="" loading="lazy" className="absolute inset-0 size-full object-contain p-1.5 drop-shadow-[0_4px_6px_rgba(0,0,0,0.6)]" />
              ) : (
                <span className="absolute inset-0 grid place-items-center font-mono text-xs text-apagado">{item.nome.slice(0, 2).toUpperCase()}</span>
              )}
            </VitrineRaridade>
            {medalha && <Medalha tipo={medalha} tamanho="pequena" className="absolute -top-2 -right-2 scale-75" />}
          </span>
          <div className="min-w-0">
            <Link to={`/itens/${item.id}`} className="block truncate text-sm after:absolute after:inset-0">
              {item.nome}
            </Link>
            <span className="text-xs text-apagado">{nomeDaCategoria(item) ?? item.tipo ?? jogoDoItem(item.appid)?.nome}</span>
          </div>
        </div>
      </td>
      <td className="px-4 py-3 text-right font-mono text-sm">
        {item.preco_atual !== null ? formatarPreco(item.preco_atual) : <span className="text-apagado">—</span>}
      </td>
      <td className="px-4 py-3 text-right text-sm">
        <Variacao valor={item.variacao_7d} />
      </td>
      <td className="px-4 py-3">
        <Tendencia pontos={historico.data} />
      </td>
      <td className="px-4 py-3 text-right font-mono text-sm text-suave">
        {item.volume_7d !== null ? formatarInteiro(item.volume_7d) : "—"}
      </td>
      <td className="pr-4 text-right text-apagado" aria-hidden>↗</td>
    </tr>
  );
}

/**
 * Mini gráfico de 30 dias com a variação do mês ao lado. Sem o número, um item que subiu
 * na semana (Var. 7d verde) mas caiu no mês (gráfico vermelho) parecia um erro.
 */
export function Tendencia({ pontos }: { pontos: PontoHistorico[] | undefined }) {
  const primeiro = pontos?.[0];
  const ultimo = pontos?.at(-1);
  if (!pontos || !primeiro || !ultimo || pontos.length < 2) {
    return <Sparkline valores={[]} />;
  }

  const variacao = ultimo.preco / primeiro.preco - 1;
  const titulo = `${formatarData(primeiro.data)} – ${formatarData(ultimo.data)}: ${formatarVariacao(variacao)}`;
  return (
    <div className="flex items-center gap-3">
      <Sparkline valores={pontos.map((ponto) => ponto.preco)} titulo={titulo} />
      <span className="text-xs">
        <Variacao valor={variacao} />
      </span>
    </div>
  );
}

function Paginacao({ pagina, total, aoMudar }: { pagina: number; total: number; aoMudar: (pagina: number) => void }) {
  const ultima = Math.ceil(total / POR_PAGINA);
  const botao = "rounded-2xl border border-bloco-borda bg-bloco px-4 py-2.5 transition-colors enabled:cursor-pointer enabled:hover:text-destaque disabled:opacity-30";
  return (
    <nav aria-label={t("Páginas", "Pages")} className="flex items-center justify-between pt-4 font-mono text-xs text-suave">
      <button type="button" className={botao} disabled={pagina <= 1} onClick={() => aoMudar(pagina - 1)}>
        ← {t("Anterior", "Previous")}
      </button>
      <span className="text-apagado">
        {pagina} / {ultima}
      </span>
      <button type="button" className={botao} disabled={pagina >= ultima} onClick={() => aoMudar(pagina + 1)}>
        {t("Próxima", "Next")} →
      </button>
    </nav>
  );
}
