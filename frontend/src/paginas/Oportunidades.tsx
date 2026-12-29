import { Fragment, useRef } from "react";
import { Link, useSearchParams } from "react-router";

import type { HorizontePrevisao } from "../api/itens";
import { type Oportunidade, type RankingOportunidades, useAtrasoDasPrevisoes, useOportunidades } from "../api/oportunidades";
import { Carregando, MensagemErro, Rotulo } from "../componentes/Basicos";
import { ChaveirosDoItem } from "../componentes/chaveiro/Chaveiro";
import { categoriaDoItem, nomeDoTema } from "../componentes/chaveiro/temas";
import { analiseDasOportunidades } from "../componentes/mascote/analise";
import { MascotesFixos } from "../componentes/mascote/MascotesFixos";
import { t, useIdioma } from "../lib/idioma";
import { JOGOS } from "../lib/jogos";
import { escreverCenario, JOGOS_DO_RANKING, lerCenario, podeDestacar, type SiglaRanking } from "../lib/oportunidades";
import { VitrineRaridade } from "../componentes/Vitrine";
import { corDaRaridade } from "../lib/raridade";
import { formatarData, formatarDataNumerica, formatarDiaMes, formatarInteiro, formatarPreco, formatarVariacao } from "../lib/formato";
import { TAXA_STEAM } from "../lib/sinal";
import { ICONES, type Indicador } from "./inicio/CardIndicador";
import { Medalha } from "./inicio/Medalha";
import { Abas, CabecalhoSecao } from "./inicio/ui";

const SIGLAS: SiglaRanking[] = ["tf2", "cs2"];
const NO_PODIO = 3;
const TAXA = `${Math.round(TAXA_STEAM * 100)}%`;

type NivelRisco = Oportunidade["risco"];
const RISCOS: Record<NivelRisco, { nome: () => string; barras: number; classe: string; cor: string }> = {
  baixo: { nome: () => t("Risco baixo", "Low risk"), barras: 1, classe: "text-destaque", cor: "var(--color-destaque)" },
  moderado: { nome: () => t("Risco moderado", "Moderate risk"), barras: 2, classe: "text-amber-300", cor: "rgb(252 211 77)" },
  alto: { nome: () => t("Risco alto", "High risk"), barras: 3, classe: "text-queda", cor: "var(--color-queda)" },
};

export function Oportunidades() {
  useIdioma();
  const [parametros, setParametros] = useSearchParams();
  const cenario = lerCenario(parametros);
  const { jogo, horizonte, pagina } = cenario;
  const { horizontes } = JOGOS_DO_RANKING[jogo];
  const { data, isPending, isError, refetch } = useOportunidades(horizonte, pagina, jogo);
  const mudar = (mudanca: Partial<typeof cenario>) => setParametros(escreverCenario(cenario, mudanca));

  const itens = data?.itens ?? [];
  // O pódio é dos três primeiros do ranking inteiro, então só existe na primeira página.
  const podio = pagina === 1 ? itens.slice(0, NO_PODIO) : [];
  const resto = itens.slice(podio.length);
  const falas = analiseDasOportunidades({ ranking: data, horizonte, pagina, tem30Dias: horizontes.includes(30) });

  return (
    // pb: o fim da página não fica escondido atrás dos mascotes de plantão no canto.
    <div className="mx-auto grid max-w-6xl grid-cols-12 gap-4 pb-44">
      <section data-tv={t("Oportunidades", "Opportunities")} className="bloco col-span-12 space-y-6 p-6 sm:p-8">
        <CabecalhoSecao
          nivel={1}
          titulo={t("Oportunidades", "Opportunities")}
          texto={t(
            `Itens que o modelo espera ver subir. Para empatar comprando e revendendo na Steam, a alta precisa passar de uns ${TAXA}, ou mais em item de centavos.`,
            `Items the model expects to rise. To break even buying and reselling on Steam, the rise has to beat about ${TAXA}, or more on items worth cents.`,
          )}
        />

        <div data-tour="oport-cenario" className="flex flex-wrap items-center gap-x-10 gap-y-4">
          <Abas
            rotulo={t("Jogo", "Game")}
            valor={jogo}
            aoMudar={(j) => mudar({ jogo: j })}
            opcoes={SIGLAS.map((s) => {
              const { sigla, nome } = JOGOS[JOGOS_DO_RANKING[s].appid]!;
              return { valor: s, rotulo: sigla, titulo: nome };
            })}
            className="bg-fundo!"
          />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-sm text-suave">{t("Daqui a", "In")}</span>
            <Abas
              rotulo={t("Horizonte da previsão", "Forecast horizon")}
              valor={horizonte}
              aoMudar={(h) => mudar({ horizonte: h })}
              opcoes={horizontes.map((h) => ({ valor: h, rotulo: t(`${h} dias`, `${h} days`) }))}
              className="bg-fundo!"
            />
            {!horizontes.includes(30) && (
              <span className="text-xs text-apagado">{t("Sem previsão de 30 dias neste jogo.", "No 30-day forecast for this game.")}</span>
            )}
          </div>
        </div>
      </section>

      {data && itens.length > 0 && <Numeros ranking={data} horizonte={horizonte} pagina={pagina} />}

      {isPending ? (
        <div className="col-span-12 rounded-bloco border border-dashed border-bloco-borda">
          <Carregando texto={t("Buscando oportunidades…", "Looking for opportunities…")} />
        </div>
      ) : isError ? (
        <div className="col-span-12 rounded-bloco border border-dashed border-bloco-borda pb-6 text-center">
          <MensagemErro titulo={t("Não foi possível carregar o ranking.", "Couldn't load the ranking.")} />
          <button type="button" onClick={() => void refetch()} className="text-sm text-destaque hover:underline">
            {t("Tentar novamente", "Try again")}
          </button>
        </div>
      ) : itens.length === 0 ? (
        <EstadoVazio data={data} jogo={jogo} voltar={() => mudar({ pagina: 1 })} />
      ) : (
        <>
          <div role="status" className="col-span-12 space-y-1.5 px-2 text-xs text-suave empty:hidden">
            {data.total_cobre_taxa === 0 && (
              <p className="text-sm text-texto">
                {t(
                  `Nenhuma alta prevista aqui paga a taxa da Steam. Mesmo se o modelo acertar, comprar e revender na Steam dá prejuízo.`,
                  `No forecast rise here covers the Steam fee. Even if the model is right, buying and reselling on Steam loses money.`,
                )}
              </p>
            )}
            {data.itens_desatualizados > 0 && (
              <p>
                {t(
                  `${formatarInteiro(data.itens_desatualizados)} usam preço de mais de uma semana atrás.`,
                  `${formatarInteiro(data.itens_desatualizados)} use a price older than a week.`,
                )}
              </p>
            )}
            <PoucoConfiaveis quantos={data.itens_pouco_confiaveis} />
          </div>

          {podio.length > 0 && (
            <section data-tv={t("Pódio", "Podium")} className="col-span-12 space-y-4">
              <div className="px-2 pt-6">
                <CabecalhoSecao titulo={t("Os três primeiros", "The top three")} extra={t(`margem em ${horizonte} dias`, `margin in ${horizonte} days`)} />
              </div>
              {/* lg:pb: espaço para os chaveiros que pendem embaixo das vitrines (só com as três lado a lado). */}
              <div data-tour="oport-podio" className="grid gap-4 lg:grid-cols-3 lg:items-end lg:pb-24">
                {podio.map((item) => (
                  <VitrineOportunidade key={item.item_id} item={item} horizonte={horizonte} />
                ))}
              </div>
            </section>
          )}

          {resto.length > 0 && (
            <section data-tv={t("Ranking", "Ranking")} className="bloco col-span-12 min-w-0">
              <div className="p-6 pb-4 sm:px-8">
                <CabecalhoSecao
                  titulo={pagina === 1 ? t("Ranking", "Ranking") : t(`Ranking, página ${pagina}`, `Ranking, page ${pagina}`)}
                  extra={<span aria-live="polite">{t(`${formatarInteiro(data.total)} itens`, `${formatarInteiro(data.total)} items`)}</span>}
                />
              </div>
              <ListaRanking itens={resto} horizonte={horizonte} />

              {data.total > data.por_pagina && (
                <nav aria-label={t("Páginas do ranking", "Ranking pages")} className="flex items-center justify-between border-t border-bloco-borda px-6 py-4 font-mono text-xs text-suave sm:px-8">
                  <button type="button" disabled={pagina <= 1} onClick={() => mudar({ pagina: pagina - 1 })} className="rounded-xl px-3 py-1.5 transition-colors enabled:hover:bg-bloco-alto enabled:hover:text-destaque disabled:opacity-30">
                    ← {t("Anterior", "Previous")}
                  </button>
                  <span className="text-apagado">{pagina} / {Math.ceil(data.total / data.por_pagina)}</span>
                  <button type="button" disabled={pagina * data.por_pagina >= data.total} onClick={() => mudar({ pagina: pagina + 1 })} className="rounded-xl px-3 py-1.5 transition-colors enabled:hover:bg-bloco-alto enabled:hover:text-destaque disabled:opacity-30">
                    {t("Próxima", "Next")} →
                  </button>
                </nav>
              )}
            </section>
          )}
        </>
      )}

      <ComoLer ranking={data} />

      <MascotesFixos falas={falas} />
    </div>
  );
}

/** Quantas altas previstas ficaram fora por não serem confiáveis, para o ranking curto não parecer falta de item. */
function PoucoConfiaveis({ quantos }: { quantos: number }) {
  if (!quantos) return null;
  return (
    <p>
      {t(
        `Fora do ranking: ${formatarInteiro(quantos)} com alta prevista, mas menos de 10 vendas por dia, preço no mínimo da Steam (US$ 0,03) ou faixa de previsão larga demais. Neles a margem engana.`,
        `Left out: ${formatarInteiro(quantos)} forecast to rise, but with under 10 sales a day, at Steam's lowest price (US$ 0.03) or with too wide a forecast range. Their margins mislead.`,
      )}
    </p>
  );
}

/** Adesivos com os números do cenário, os mesmos da landing e do detalhe do item. */
function Numeros({ ranking, horizonte, pagina }: { ranking: RankingOportunidades; horizonte: number; pagina: number }) {
  const itens = ranking.itens;
  const primeiro = itens[0]!;
  const baixos = itens.filter((item) => item.risco === "baixo").length;
  const altos = itens.filter((item) => item.risco === "alto").length;

  const indicadores: Indicador[] = [
    {
      rotulo: t("Pagam a taxa", "Cover the fee"),
      valor: `${formatarInteiro(ranking.total_cobre_taxa)} / ${formatarInteiro(ranking.total)}`,
      detalhe: t(`das altas previstas em ${horizonte} dias`, `of the rises forecast in ${horizonte} days`),
      icone: "oportunidade",
      verso: { rotulo: t("Sem previsão compatível", "No matching forecast"), valor: formatarInteiro(ranking.itens_sem_previsao_compativel) },
    },
    {
      rotulo: pagina === 1 ? t("Primeiro do ranking", "Top of the ranking") : t("Primeiro da página", "Top of this page"),
      valor: formatarVariacao(primeiro.margem_estimada),
      detalhe: primeiro.nome,
      icone: "variacao",
      verso: { rotulo: t("Após a taxa", "After fee"), valor: formatarVariacao(primeiro.margem_apos_taxa) },
    },
    {
      rotulo: t("Risco baixo", "Low risk"),
      valor: `${baixos} / ${itens.length}`,
      detalhe: t("nesta página", "on this page"),
      icone: "volume",
      verso: { rotulo: t("Risco alto", "High risk"), valor: `${altos} / ${itens.length}` },
    },
    {
      rotulo: t("Preços de", "Prices from"),
      valor: ranking.data_base ? formatarDiaMes(ranking.data_base) : "—",
      detalhe: t("data-base do ranking", "ranking base date"),
      icone: "calendario",
      verso: { rotulo: t("Horizonte", "Horizon"), valor: t(`${horizonte} dias`, `${horizonte} days`), extra: t("média da janela prevista", "average of the predicted window") },
    },
  ];

  return (
    <dl data-tour="oport-numeros" className="col-span-12 grid grid-cols-12 gap-4">
      {indicadores.map(({ rotulo, valor, detalhe, icone, verso }, i) => (
        <div key={rotulo} className="bloco col-span-6 flex min-w-0 flex-col gap-3 p-5 xl:col-span-3">
          <div className="flex items-center justify-between gap-2">
            <dt className="truncate text-xs text-suave">{rotulo}</dt>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 text-apagado">
              <path d={ICONES[icone]} />
            </svg>
          </div>
          {/* Só a margem do primeiro pode ser ganho, e só quando paga a taxa: é o único número em verde. */}
          <dd className={`truncate font-mono text-2xl leading-none sm:text-3xl ${i === 1 && podeDestacar(primeiro) ? "text-destaque" : "text-texto"}`}>{valor}</dd>
          <dd className="truncate text-xs text-apagado" title={detalhe}>{detalhe}</dd>
          <dd className="mt-auto truncate border-t border-bloco-borda pt-3 font-mono text-[11px] text-apagado" title={verso.extra}>
            {verso.rotulo}: <span className="text-suave">{verso.valor}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Um dos três primeiros, numa vitrine como a do detalhe do item: o item no fundo com brilho,
 * a margem em número grande e o risco logo abaixo. O primeiro lugar é mais alto e
 * leva a medalha se a alta prevista paga a taxa da Steam; sem isso, ou
 * com previsão velha, a margem não fica nem em verde.
 */
function VitrineOportunidade({ item, horizonte }: { item: Oportunidade; horizonte: HorizontePrevisao }) {
  const primeiro = item.posicao === 1;
  const corDaMargem = podeDestacar(item) ? "text-destaque" : "text-texto";
  const categoria = categoriaDoItem(item);
  const card = useRef<HTMLAnchorElement>(null);

  return (
    // Os chaveiros ficam fora do link: arrastar um deles não pode abrir o item ao soltar.
    <div className={`relative min-w-0 ${primeiro ? "lg:order-2" : item.posicao === 2 ? "lg:order-1" : "lg:order-3"}`}>
      <Link
        ref={card}
        to={`/itens/${item.item_id}?horizonte=${horizonte}`}
        data-poleiro
        className={`group flex min-w-0 flex-col overflow-hidden rounded-bloco border bg-bloco p-2 transition-colors hover:border-destaque/50 ${
          primeiro ? "border-destaque/40" : "border-bloco-borda"
        }`}
      >
        <div className="flex h-10 items-center justify-between px-3">
          <Rotulo destaque={primeiro}>{t(`${item.posicao}º lugar`, `#${item.posicao}`)}</Rotulo>
          <span className="font-mono text-sm text-apagado transition-colors group-hover:text-destaque" aria-hidden>↗</span>
        </div>

        <VitrineRaridade
          cor={corDaRaridade(item)}
          forte={primeiro}
          className={`select-none ${primeiro ? "aspect-[4/3]" : "aspect-[16/10]"}`}
        >
          {item.icon_url ? (
            <img
              src={`${item.icon_url}/256fx256f`}
              alt=""
              draggable={false}
              className="absolute top-1/2 left-1/2 w-[46%] -translate-x-1/2 -translate-y-1/2 -rotate-12 drop-shadow-[0_18px_30px_rgba(0,0,0,0.7)] transition-transform duration-500 group-hover:scale-105 group-hover:-rotate-6"
            />
          ) : (
            <span className="absolute inset-0 grid place-items-center font-mono text-4xl text-apagado">{item.nome.slice(0, 2).toUpperCase()}</span>
          )}
          {primeiro && podeDestacar(item) && <Medalha tipo="margem" className="absolute top-2 left-4 z-10 -rotate-[8deg]" />}
          {categoria && (
            <span className="absolute top-3 right-4 rounded-full bg-fundo/60 px-2.5 py-1 font-mono text-[11px] text-suave backdrop-blur-sm">
              {nomeDoTema(categoria.nome)}
            </span>
          )}
        </VitrineRaridade>

        <div className="flex flex-1 flex-col gap-4 px-3 pt-5 pb-3">
          <p className="line-clamp-2 text-base leading-snug">{item.nome}</p>
          <div>
            <p className={`font-mono leading-none ${corDaMargem} ${primeiro ? "text-5xl" : "text-4xl"}`}>{formatarVariacao(item.margem_estimada)}</p>
            <p className="mt-2 font-mono text-[11px] text-suave">
              {t(`${formatarVariacao(item.margem_apos_taxa)} depois da taxa da Steam`, `${formatarVariacao(item.margem_apos_taxa)} after the Steam fee`)}
            </p>
            {!item.cobre_taxa && <p className="mt-1 text-xs text-suave">{t("A alta prevista não paga a taxa.", "The forecast rise doesn't cover the fee.")}</p>}
            {item.desatualizada && <p className="mt-1 text-xs text-suave">{t("Preço de mais de uma semana atrás.", "Price from over a week ago.")}</p>}
          </div>
          <div className="flex items-center gap-2 font-mono text-sm">
            <span>{formatarPreco(item.preco_atual)}</span>
            <span className="text-apagado" aria-hidden>→</span>
            <span className={corDaMargem}>{formatarPreco(item.preco_previsto)}</span>
            <span className="sr-only">{t("preço de hoje e média prevista", "today's price and predicted average")}</span>
          </div>
          <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1">
            <SeloRisco risco={item.risco} titulo={item.motivos_risco.join(" ")} />
            <span className="font-mono text-[11px] text-apagado">
              {formatarDiaMes(item.janela_inicio)} a {formatarDiaMes(item.janela_fim)}
            </span>
          </div>
        </div>
      </Link>
      <ChaveirosDoItem item={{ ...item, id: item.item_id }} parede={card} direita="1.5rem" className="hidden lg:block" />
    </div>
  );
}

/** O risco em texto colorido com um medidor de três barras, nas cores do site (verde, âmbar e coral). */
function SeloRisco({ risco, titulo }: { risco: NivelRisco; titulo?: string }) {
  const { nome, barras, classe, cor } = RISCOS[risco];
  return (
    <span title={titulo} className={`inline-flex items-center gap-2 text-xs whitespace-nowrap ${classe}`}>
      <span className="flex items-end gap-0.5" aria-hidden>
        {[1, 2, 3].map((barra) => (
          <span
            key={barra}
            className="w-1 rounded-sm"
            style={{ height: 4 + barra * 3, background: cor, opacity: barra <= barras ? 1 : 0.2 }}
          />
        ))}
      </span>
      {nome()}
    </span>
  );
}

// Ao lado do menu, a tabela só cabe a partir do xl; antes disso cada item é um cartão.
const COLUNAS = "xl:grid-cols-[2.5rem_minmax(0,1fr)_6rem_6rem_5rem_7rem_8rem]";

/** Do quarto lugar em diante (ou a página toda, depois da primeira), no estilo da lista do Explorar. */
function ListaRanking({ itens, horizonte }: { itens: Oportunidade[]; horizonte: HorizontePrevisao }) {
  // A ordem é pela margem após a taxa, então um aviso só separa quem paga de quem não paga.
  const primeiroSemPagar = itens.find((item) => !item.cobre_taxa)?.item_id;
  return (
    <div data-tour="oport-ranking">
      <div className={`hidden ${COLUNAS} items-center gap-4 border-y border-bloco-borda px-6 py-3 xl:grid sm:px-8`}>
        <Rotulo>#</Rotulo>
        <Rotulo>{t("Item", "Item")}</Rotulo>
        <span className="text-right"><Rotulo>{t("Hoje", "Today")}</Rotulo></span>
        <span className="text-right"><Rotulo>{t("Prevista", "Predicted")}</Rotulo></span>
        <span className="text-right"><Rotulo>{t("Margem", "Margin")}</Rotulo></span>
        <span className="text-right"><Rotulo>{t("Após a taxa ↓", "After fee ↓")}</Rotulo></span>
        <Rotulo>{t("Risco", "Risk")}</Rotulo>
      </div>
      <ol className="divide-y divide-bloco-borda px-2 pb-2">
        {itens.map((item) => (
          <Fragment key={item.item_id}>
            {item.item_id === primeiroSemPagar && (
              <li className="px-3 py-3 text-xs text-suave sm:px-6">
                {t(`Daqui para baixo, a alta prevista não paga a taxa da Steam.`, `From here down, the forecast rise doesn't cover the Steam fee.`)}
              </li>
            )}
            <LinhaRanking item={item} horizonte={horizonte} />
          </Fragment>
        ))}
      </ol>
    </div>
  );
}

function LinhaRanking({ item, horizonte }: { item: Oportunidade; horizonte: HorizontePrevisao }) {
  const categoria = categoriaDoItem(item);
  return (
    <li className={`group relative grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-3 gap-y-3 rounded-2xl px-3 py-3.5 transition-colors hover:bg-bloco-alto sm:px-6 ${COLUNAS} xl:items-center xl:gap-4`}>
      <span className="font-mono text-sm text-apagado">{String(item.posicao).padStart(2, "0")}</span>

      {/* pr: o nome não passa por baixo dos chaveiros mini, que pendem do topo desta coluna. Entre 1280 e 1440
          a tabela é estreita demais para os dois, e fica o nome. */}
      <div className="relative flex min-w-0 items-center gap-3 sm:pr-24 xl:pr-0 min-[90rem]:pr-24">
        <ChaveirosDoItem item={{ ...item, id: item.item_id }} tamanho="mini" direita="0.25rem" className="-top-4! hidden sm:block xl:hidden min-[90rem]:block" />
        <Miniatura item={item} />
        <div className="min-w-0">
          {/* A linha inteira é clicável, menos o risco (que abre os motivos). */}
          <Link to={`/itens/${item.item_id}?horizonte=${horizonte}`} className="block truncate text-sm after:absolute after:inset-0 group-hover:text-destaque">
            {item.nome}
          </Link>
          <p className="truncate text-xs text-apagado">
            {categoria ? nomeDoTema(categoria.nome) : (item.tipo ?? " ")}
            {item.desatualizada && <span className="text-suave">{t(", preço antigo", ", old price")}</span>}
          </p>
        </div>
      </div>

      <dl className="col-span-2 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4 xl:contents">
        <div className="xl:text-right">
          <dt className="text-[11px] text-apagado xl:sr-only">{t("Hoje", "Today")}</dt>
          <dd className="font-mono">{formatarPreco(item.preco_atual)}</dd>
        </div>
        <div className="xl:text-right">
          <dt className="text-[11px] text-apagado xl:sr-only">{t("Prevista", "Predicted")}</dt>
          <dd className="font-mono">{formatarPreco(item.preco_previsto)}</dd>
        </div>
        <div className="xl:text-right">
          <dt className="text-[11px] text-apagado xl:sr-only">{t("Margem", "Margin")}</dt>
          <dd className={`font-mono ${podeDestacar(item) ? "text-destaque" : ""}`}>{formatarVariacao(item.margem_estimada)}</dd>
          <dd className="font-mono text-[11px] text-apagado">+{formatarPreco(item.diferenca_estimada)}</dd>
        </div>
        <div className="xl:text-right">
          <dt className="text-[11px] text-apagado xl:sr-only">{t("Após a taxa", "After fee")}</dt>
          <dd className={`font-mono ${podeDestacar(item) ? "text-destaque" : "text-suave"}`}>{formatarVariacao(item.margem_apos_taxa)}</dd>
        </div>
      </dl>

      <div className="relative z-10 col-span-2 xl:col-span-1">
        <MotivosRisco item={item} />
      </div>
    </li>
  );
}

/** A imagem do item pequena, no mesmo fundo de raridade (brilho, pontinhos e traço) das vitrines. */
function Miniatura({ item }: { item: Oportunidade }) {
  return (
    <VitrineRaridade cor={corDaRaridade(item)} className="h-12 w-16 shrink-0 rounded-xl">
      {item.icon_url ? (
        <img src={`${item.icon_url}/128fx128f`} alt="" draggable={false} className="absolute inset-0 size-full object-contain p-1.5 drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)]" />
      ) : (
        <span className="absolute inset-0 grid place-items-center font-mono text-xs text-apagado">{item.nome.slice(0, 2).toUpperCase()}</span>
      )}
    </VitrineRaridade>
  );
}

function MotivosRisco({ item }: { item: Oportunidade }) {
  return (
    <details className="text-xs">
      <summary className="w-fit cursor-pointer list-none underline-offset-4 hover:underline [&::-webkit-details-marker]:hidden" aria-label={t(`${RISCOS[item.risco].nome()} em ${item.nome}: ver motivos`, `${RISCOS[item.risco].nome()} on ${item.nome}: see reasons`)}>
        <SeloRisco risco={item.risco} />
      </summary>
      <div className="mt-2 space-y-1.5 text-suave">
        {item.motivos_risco.map((motivo) => <p key={motivo}>{motivo}</p>)}
        <p className="font-mono text-[11px] text-apagado">
          {t("Vendas por dia", "Sales per day")}: {item.volume_medio_7d === null ? "—" : formatarInteiro(Math.round(item.volume_medio_7d))}
          {", "}
          {t("oscilação diária", "daily swing")}: {item.volatilidade_30d === null ? "—" : `${(item.volatilidade_30d * 100).toFixed(1).replace(".", ",")}%`}
        </p>
      </div>
    </details>
  );
}

/** Como ler o ranking: os três termos em texto corrido, sem cartão em volta. */
function ComoLer({ ranking }: { ranking: RankingOportunidades | undefined }) {
  const termos = [
    {
      termo: t("Margem", "Margin"),
      texto: t(
        `Quanto o preço previsto passa do preço de hoje, sem descontar nada. Quem vende na Steam paga 5% à Steam e 10% ao jogo, no mínimo um centavo cada; por isso a taxa pesa mais em item barato. A ordem é pelo que sobra após a taxa.`,
        `How far the predicted price is above today's, with nothing taken out. Sellers on Steam pay 5% to Steam and 10% to the game, at least one cent each, so the fee weighs more on cheap items. The order follows what's left after the fee.`,
      ),
    },
    {
      termo: t("Risco", "Risk"),
      texto: t(
        "Alto com menos de 10 vendas por dia ou oscilação diária a partir de 10%. Moderado com menos de 100 vendas ou a partir de 5%. A largura da faixa da previsão também conta.",
        "High under 10 sales a day or a daily swing from 10% up. Moderate under 100 sales or from 5% up. The width of the forecast range counts too.",
      ),
    },
    {
      termo: t("Previsão", "Forecast"),
      texto: ranking?.data_base
        ? t(
            `Média de uma janela de dias em volta do horizonte, com preços de ${formatarData(ranking.data_base)}. É estimativa, não recomendação de investimento.`,
            `Average over a window of days around the horizon, with prices from ${formatarData(ranking.data_base)}. It's an estimate, not investment advice.`,
          )
        : t(
            "Média de uma janela de dias em volta do horizonte. É estimativa, não recomendação de investimento.",
            "Average over a window of days around the horizon. It's an estimate, not investment advice.",
          ),
    },
  ];

  return (
    <section data-tv={t("Como ler", "How to read it")} className="col-span-12 space-y-4 pt-6">
      <h2 className="px-2 text-2xl titulo">{t("Como ler o ranking", "How to read the ranking")}</h2>
      <dl className="grid gap-4 md:grid-cols-3">
        {termos.map(({ termo, texto }) => (
          <div key={termo} data-poleiro className="bloco space-y-2 p-6">
            <dt><Rotulo>{termo}</Rotulo></dt>
            <dd className="text-sm leading-relaxed text-suave">{texto}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function EstadoVazio({ data, jogo, voltar }: { data: RankingOportunidades; jogo: SiglaRanking; voltar: () => void }) {
  // Sem previsão compatível com o último preço: diz de quando são as últimas, em vez de prometer que saem logo.
  const { dataPrevisao, dataPreco } = useAtrasoDasPrevisoes(data.motivo === "aguardando_previsoes", jogo);
  const mensagens = {
    sem_modelo_ativo: [
      t("Previsão ainda indisponível para este horizonte.", "Forecast not available for this horizon yet."),
      t("O modelo deste horizonte ainda não foi publicado. Tente outro horizonte.", "The model for this horizon hasn't been published yet. Try another horizon."),
    ],
    aguardando_previsoes: [
      t("As previsões estão atrás dos preços mais recentes.", "Forecasts are behind the latest prices."),
      dataPrevisao && dataPreco
        ? t(
            `As últimas previsões usam preços de ${formatarDataNumerica(dataPrevisao)}, e já há preços até ${formatarDataNumerica(dataPreco)}. O ranking volta quando sair a próxima rodada de previsões.`,
            `The latest forecasts use prices from ${formatarDataNumerica(dataPrevisao)}, and prices now run through ${formatarDataNumerica(dataPreco)}. The ranking returns with the next round of forecasts.`,
          )
        : t(
            "O ranking volta quando sair a próxima rodada de previsões.",
            "The ranking returns with the next round of forecasts.",
          ),
    ],
    sem_margem_positiva: [
      data.itens_pouco_confiaveis > 0
        ? t("Nenhuma alta prevista confiável neste cenário.", "No reliable forecast rise in this scenario.")
        : t("Nenhuma alta prevista neste cenário.", "No forecast rise in this scenario."),
      t("Tente outro horizonte.", "Try another horizon."),
    ],
  } as const;
  const [titulo, detalhe] = data.motivo
    ? mensagens[data.motivo]
    : [t("Nenhum item nesta página.", "No items on this page."), t("Volte ao início do ranking.", "Go back to the start of the ranking.")];
  return (
    <div className="col-span-12 flex flex-col items-center rounded-bloco border border-dashed border-bloco-borda px-4 pb-8">
      <MensagemErro titulo={titulo} detalhe={detalhe} />
      <div className="pb-4 text-center text-xs text-suave empty:hidden">
        <PoucoConfiaveis quantos={data.itens_pouco_confiaveis} />
      </div>
      {data.motivo ? (
        <Link to="/itens" className="text-sm text-destaque hover:underline">{t("Explorar itens →", "Explore items →")}</Link>
      ) : (
        <button type="button" onClick={voltar} className="text-sm text-destaque hover:underline">{t("Primeira página", "First page")}</button>
      )}
    </div>
  );
}
