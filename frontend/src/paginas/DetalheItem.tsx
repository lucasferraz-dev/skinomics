import { type ReactNode, useEffect, useRef } from "react";
import { Link, useParams, useSearchParams } from "react-router";

import { ErroApi } from "../api/cliente";
import { type HorizontePrevisao, type ItemResumo, type PontoHistorico, useHistorico, useItem, usePrevisao } from "../api/itens";
import { useMovimentos } from "../api/movimentos";
import { Carregando, LuzBotao, MensagemErro, Rotulo, Variacao } from "../componentes/Basicos";
import { BotaoCriarAlerta } from "../componentes/alertas/CriarAlerta";
import { BotaoAcompanhar } from "../componentes/BotaoAcompanhar";
import { CardItem } from "../componentes/CardItem";
import { CompraOuEspera } from "../componentes/CompraOuEspera";
import { ChaveirosDoItem } from "../componentes/chaveiro/Chaveiro";
import { IconeTema } from "../componentes/chaveiro/IconeTema";
import { categoriaDoItem, nomeDoTema, temasDoItem } from "../componentes/chaveiro/temas";
import { GraficoHistorico } from "../componentes/GraficoHistorico";
import { ItemGiravel } from "../componentes/ItemGiravel";
import { VitrineRaridade } from "../componentes/Vitrine";
import { analiseDoItem } from "../componentes/mascote/analise";
import { MascotesFixos } from "../componentes/mascote/MascotesFixos";
import { PrevisaoPreco } from "../componentes/PrevisaoPreco";
import { MedidorSinal } from "../componentes/SinalModelo";
import { oNormal, oQueMudou } from "../componentes/TextoMovimento";
import { t, useIdioma } from "../lib/idioma";
import { corDaRaridade } from "../lib/raridade";
import { diasAntes, formatarData, formatarDataNumerica, formatarInteiro, formatarPreco, formatarVariacao } from "../lib/formato";
import { emReais, useCambio } from "../lib/cambio";
import { jogoDoItem } from "../lib/jogos";
import { movimentosDoItem } from "../lib/movimentos";
import { previsaoDesatualizada, sinalDoModelo } from "../lib/sinal";
import { ICONES, type Indicador } from "./inicio/CardIndicador";
import { motivoDaVitrine } from "./inicio/dados";
import { useDestaquesDaSemana } from "./inicio/Destaques";
import { Medalha } from "./inicio/Medalha";
import { Abas } from "./inicio/ui";
import { semVendaRecente } from "../lib/venda";

const PERIODOS = { "7d": 7, "30d": 30, "90d": 90, "1a": 365, tudo: null } as const;
type Periodo = keyof typeof PERIODOS;

export function DetalheItem() {
  useIdioma();
  const id = Number(useParams().id);
  const { data: item, isPending, error } = useItem(id);

  // Sem restauração de rolagem no roteador: vindo de "Itens parecidos" (no fim da página), volta ao topo.
  // Com chaves: o efeito não pode devolver o retorno do scrollTo, que o React chamaria como limpeza.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  if (isPending) return <Carregando />;
  if (error) {
    const naoExiste = error instanceof ErroApi && error.status === 404;
    return (
      <MensagemErro
        titulo={naoExiste ? t("Item não encontrado.", "Item not found.") : t("Não foi possível carregar o item.", "Couldn't load the item.")}
        detalhe={naoExiste ? t("Ele pode ter saído do catálogo.", "It may have left the catalog.") : t("Recarregue a página em alguns segundos.", "Reload the page in a few seconds.")}
      />
    );
  }
  return <Conteudo item={item} />;
}

function Conteudo({ item }: { item: ItemResumo }) {
  const [parametros, setParametros] = useSearchParams();
  const horizonteUrl = Number(parametros.get("horizonte"));
  const horizonte: HorizontePrevisao = horizonteUrl === 15 || horizonteUrl === 30 ? horizonteUrl : 7;
  function alterarParametro(nome: string, valor: string) {
    setParametros((atuais) => {
      const novos = new URLSearchParams(atuais);
      novos.set(nome, valor);
      return novos;
    }, { replace: true });
  }
  const periodo: Periodo = (parametros.get("periodo") as Periodo | null) ?? "30d";
  const dias = PERIODOS[periodo] ?? null;
  // A janela conta a partir do último preço do item, como a variação da API.
  const inicio = item.data_preco && dias ? diasAntes(item.data_preco, dias) : undefined;
  const historico = useHistorico(item.id, inicio, item.data_preco !== null);
  const previsao = usePrevisao(item.id, horizonte);
  const { itens: catalogo, medalhas } = useDestaquesDaSemana();

  const categoria = categoriaDoItem(item);
  const parecidos = categoria
    ? catalogo
        .filter((outro) => outro.id !== item.id && categoriaDoItem(outro)?.nome === categoria.nome)
        .sort((a, b) => (b.volume_7d ?? 0) - (a.volume_7d ?? 0))
        .slice(0, 4)
    : [];
  const sinal = sinalDoModelo(previsao.data, item.volume_7d, item.data_preco);
  const falas = analiseDoItem({
    item,
    sinal: previsao.isPending ? undefined : sinal,
    previsao: previsao.data,
    previsaoCarregando: previsao.isPending,
    horizonte,
    pontos: historico.data,
    medalha: medalhas.get(item.id),
    categoria: categoria?.nome,
    parecidos: parecidos.length,
  });

  return (
    // pb: o fim da página não fica escondido atrás dos mascotes de plantão no canto.
    <div className="mx-auto max-w-6xl space-y-4 pb-44">
      <nav aria-label={t("Trilha", "Breadcrumb")} className="flex flex-wrap items-center gap-2 pb-2 font-mono text-xs text-apagado">
        <Link to="/itens" className="text-suave transition-colors hover:text-destaque">
          ← {t("Explorar itens", "Explore items")}
        </Link>
        {categoria && (
          <>
            <span aria-hidden>/</span>
            <Link to={`/itens?categoria=${encodeURIComponent(categoria.nome)}`} className="text-suave transition-colors hover:text-destaque">
              {nomeDoTema(categoria.nome)}
            </Link>
          </>
        )}
      </nav>

      <Hero item={item} medalha={medalhas.get(item.id) ?? motivoDaVitrine(item.id)} />

      <CompraOuEspera item={item} />

      <div data-tv={t("Gráfico e previsão", "Chart and forecast")} className="grid gap-4 lg:grid-cols-12 lg:items-start">
        <section data-tour="item-grafico" className="bloco min-w-0 p-5 sm:p-7 lg:col-span-8">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <Rotulo destaque>{t("Histórico de preço", "Price history")}</Rotulo>
            <Abas
              className="bg-fundo!"
              rotulo={t("Período do gráfico", "Chart period")}
              valor={periodo}
              aoMudar={(opcao) => alterarParametro("periodo", opcao)}
              opcoes={(Object.keys(PERIODOS) as Periodo[]).map((opcao) => ({
                valor: opcao,
                rotulo: opcao === "1a" ? t("1a", "1y") : opcao === "tudo" ? t("tudo", "all") : opcao,
              }))}
            />
          </div>

          <div className="min-h-80">
            {item.data_preco === null ? (
              <MensagemErro titulo={t("Este item ainda não tem preços coletados.", "This item has no collected prices yet.")} />
            ) : historico.isPending ? (
              <Carregando texto={t("Carregando histórico…", "Loading history…")} />
            ) : historico.isError ? (
              <MensagemErro titulo={t("Não foi possível carregar o histórico.", "Couldn't load the history.")} />
            ) : (
              <GraficoHistorico pontos={historico.data} previsao={previsao.data} dataPreco={item.data_preco} altura={460} />
            )}
          </div>

          {historico.data && historico.data.length > 0 && <ResumoPeriodo pontos={historico.data} />}
        </section>

        <aside className="grid min-w-0 gap-4 sm:grid-cols-2 lg:col-span-4 lg:grid-cols-1">
          <div className="bloco p-5 sm:p-6">
            <MedidorSinal sinal={sinal} horizonte={horizonte} dataBase={previsao.data?.data_base} carregando={previsao.isPending} />
          </div>
          <div data-tour="item-previsao" className="bloco p-5 sm:p-6">
            <PrevisaoPreco
              consulta={previsao} horizonte={horizonte} dataPreco={item.data_preco}
              aoMudarHorizonte={(valor) => alterarParametro("horizonte", String(valor))}
            />
          </div>
        </aside>
      </div>

      {categoria && parecidos.length > 0 && (
        <section data-tour="item-parecidos" data-tv={t("Itens parecidos", "Similar items")} className="space-y-5 pt-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-3xl leading-tight titulo sm:text-4xl">{t("Itens parecidos", "Similar items")}</h2>
            <Link
              to={`/itens?categoria=${encodeURIComponent(categoria.nome)}`}
              className="group/botao inline-flex items-center gap-1.5 text-sm text-destaque"
            >
              <span className="bg-[linear-gradient(currentColor,currentColor)] bg-[length:0%_1px] bg-left-bottom bg-no-repeat pb-0.5 transition-[background-size] duration-300 group-hover/botao:bg-[length:100%_1px]">
                {t("Ver todos", "See all")}: {nomeDoTema(categoria.nome)}
              </span>
              <span aria-hidden className="transition-transform duration-300 group-hover/botao:translate-x-1">→</span>
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {parecidos.map((outro) => (
              <CardItem key={outro.id} item={outro} medalha={medalhas.get(outro.id)} />
            ))}
          </div>
        </section>
      )}

      <p className="pt-4 text-xs text-apagado">
        {t(
          "Preços em US$ do Mercado da Steam, um por dia. Dia sem venda repete o último preço. Previsão não é recomendação de investimento.",
          "Prices in US$ from the Steam Market, one a day. A day with no sales repeats the last price. Forecasts aren't investment advice.",
        )}
      </p>

      <MascotesFixos falas={falas} />
    </div>
  );
}

/**
 * Topo da página em blocos: o nome, o preço e as ações num bloco; o item girando numa vitrine na cor da
 * raridade ao lado (com os chaveiros pendurados embaixo); os números do item em blocos menores.
 */
function Hero({ item, medalha }: { item: ItemResumo; medalha?: Parameters<typeof Medalha>[0]["tipo"] }) {
  const card = useRef<HTMLDivElement>(null);
  const categoria = categoriaDoItem(item);
  const jogo = jogoDoItem(item.appid);
  const cor = corDaRaridade(item);
  // Selos do evento e da qualidade (os mesmos dos chaveiros), sem repetir o jogo e a categoria.
  const selos = temasDoItem(item).filter((tema) => !tema.texto && tema.nome !== categoria?.nome);
  const urlSteam = `https://steamcommunity.com/market/listings/${item.appid}/${encodeURIComponent(item.market_hash_name)}`;
  // A faixa de 80% da previsão de 7 dias vira um atalho no formulário do alerta.
  const previsao = usePrevisao(item.id, 7).data;
  const reais = emReais(item.preco_atual, useCambio().data);
  const faixa =
    previsao?.disponivel && previsao.intervalo_inferior != null && previsao.intervalo_superior != null
      ? { inferior: previsao.intervalo_inferior, superior: previsao.intervalo_superior }
      : undefined;

  return (
    <section data-tv={t("O item", "The item")} className="grid gap-4 lg:grid-cols-12">
      <div data-tour="item-topo" className="bloco flex min-w-0 flex-col justify-between gap-8 p-6 sm:p-8 lg:col-span-7">
        <div className="space-y-4">
          <Rotulo destaque>
            {categoria && jogo
              ? t(`${nomeDoTema(categoria.nome)} de ${jogo.nome}`, `${jogo.nome} ${nomeDoTema(categoria.nome)}`)
              : (categoria ? nomeDoTema(categoria.nome) : undefined) ?? item.tipo ?? jogo?.nome ?? "Item"}
          </Rotulo>
          {/* Quebra em vez de cortar: no celular, o nome cortado escondia qual item era. */}
          <h1 data-poleiro="texto" className="text-4xl leading-[1.05] text-balance titulo sm:text-5xl">
            {item.nome}
          </h1>
          {selos.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {selos.map((tema) => (
                <span
                  key={tema.nome}
                  className="inline-flex items-center gap-1.5 rounded-full border border-bloco-borda bg-bloco-alto px-2.5 py-1 text-xs"
                  style={{ color: tema.cor }}
                >
                  <IconeTema tema={tema} tamanho={13} />
                  {nomeDoTema(tema.nome)}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-6">
          <div className="space-y-1">
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-mono text-4xl sm:text-5xl">
                {item.preco_atual !== null ? formatarPreco(item.preco_atual) : "—"}
              </span>
              <Variacao valor={item.variacao_7d} sufixo="7d" />
            </div>
            {reais && <p className="font-mono text-sm text-suave">{reais}</p>}
            {item.data_preco && (
              <p className="font-mono text-[11px] text-apagado">{t(`Cotação de ${formatarData(item.data_preco)} no Mercado da Steam`, `Quote from ${formatarData(item.data_preco)} on the Steam Market`)}</p>
            )}
          </div>
          {semVendaRecente(item) && <AvisoSemVenda dataUltimaVenda={item.data_ultima_venda ?? null} />}
          <AvisoMovimento item={item} />

          <div data-tour="item-acompanhar" className="flex flex-wrap items-start gap-3">
            <BotaoAcompanhar itemId={item.id} />
            <BotaoCriarAlerta item={item} faixa={faixa} />
            <a
              href={urlSteam}
              target="_blank"
              rel="noopener noreferrer"
              className="group/botao relative inline-flex items-center gap-2 overflow-hidden rounded-2xl bg-destaque px-4 py-2.5 text-sm font-semibold whitespace-nowrap text-fundo active:translate-y-px"
            >
              <LuzBotao forte />
              {t("Ver no Mercado da Steam", "View on the Steam Market")}
              <span aria-hidden>↗</span>
            </a>
          </div>
        </div>
      </div>

      {/* A vitrine ocupa o bloco inteiro e os chaveiros pendem para fora; empilhado (celular), a margem evita que caiam sobre os números */}
      <div className="bloco flex min-w-0 flex-col p-2.5 max-lg:mb-20 lg:col-span-5 lg:row-span-2">
        <div className="relative flex-1">
          <div ref={card} data-poleiro className="aspect-[5/4] select-none lg:aspect-auto lg:h-full lg:min-h-[24rem]">
            <VitrineRaridade cor={cor} forte className="size-full">
              {item.icon_url ? (
                <ItemGiravel
                  key={item.id}
                  src={`${item.icon_url}/360fx360f`}
                  alt={item.nome}
                  className="absolute inset-x-[14%] top-[14%] bottom-[16%] transition duration-500 starting:scale-90 starting:opacity-0"
                />
              ) : (
                <span className="absolute inset-0 grid place-items-center font-mono text-5xl text-apagado">
                  {item.nome.slice(0, 2).toUpperCase()}
                </span>
              )}
              {medalha && <Medalha key={`medalha-${item.id}`} tipo={medalha} className="absolute top-3 left-4 z-10 -rotate-[8deg] sm:left-6" />}
              {jogo && (
                <span className="absolute top-4 right-4 rounded-full border border-bloco-borda bg-bloco/80 px-2.5 py-1 font-mono text-[11px] text-suave">
                  {jogo.sigla}
                </span>
              )}
            </VitrineRaridade>
          </div>
          <ChaveirosDoItem item={item} parede={card} direita="1.5rem" />
        </div>
      </div>

      <Indicadores item={item} />
    </section>
  );
}

/** Adesivos com os números do item, iguais aos da landing (dá para descolar a ponta e ler o verso). */
function Indicadores({ item }: { item: ItemResumo }) {
  const previsao = usePrevisao(item.id, 7);
  const prevista = previsao.data?.disponivel ? previsao.data : undefined;
  // Previsão velha: o número dela não vira manchete de "previsão em 7 dias"; o adesivo diz de quando ela é.
  const velha = previsaoDesatualizada(prevista, item.data_preco);
  const volume = item.volume_7d;

  const indicadores: Indicador[] = [
    {
      rotulo: t("Preço atual", "Current price"),
      valor: item.preco_atual !== null ? formatarPreco(item.preco_atual) : "—",
      detalhe: semVendaRecente(item)
        ? item.data_ultima_venda
          ? t(`Última venda em ${formatarData(item.data_ultima_venda)}`, `Last sale on ${formatarData(item.data_ultima_venda)}`)
          : t("Sem venda registrada", "No recorded sale")
        : item.data_preco
          ? t(`Cotação de ${formatarData(item.data_preco)}`, `Quote from ${formatarData(item.data_preco)}`)
          : t("Sem cotação ainda", "No quote yet"),
      icone: "preco",
      verso: { rotulo: t("Moeda", "Currency"), valor: "US$", extra: t("Mercado da Comunidade Steam", "Steam Community Market") },
    },
    {
      rotulo: t("Variação em 7 dias", "7-day change"),
      valor:
        item.variacao_7d !== null ? (
          <span className={item.variacao_7d < 0 ? "text-queda" : item.variacao_7d > 0 ? "text-destaque" : undefined}>
            {formatarVariacao(item.variacao_7d)}
          </span>
        ) : (
          "—"
        ),
      detalhe: t("contra o preço de uma semana atrás", "against the price a week ago"),
      icone: "variacao",
      verso: { rotulo: t("Conta só dias com preço", "Counts only days with a price"), valor: t("7 dias", "7 days") },
    },
    {
      rotulo: t("Previsão em 7 dias", "7-day forecast"),
      valor: velha ? t("Antiga", "Outdated") : prevista?.preco_previsto != null ? formatarPreco(prevista.preco_previsto) : "—",
      detalhe:
        velha && prevista?.data_base
          ? t(`feita com o preço de ${formatarDataNumerica(prevista.data_base)}`, `made from the ${formatarDataNumerica(prevista.data_base)} price`)
          : prevista?.variacao_prevista != null
          ? t(`${formatarVariacao(prevista.variacao_prevista)} sobre o preço-base`, `${formatarVariacao(prevista.variacao_prevista)} over the base price`)
          : previsao.isPending
            ? t("Carregando previsão…", "Loading forecast…")
            : t("Previsão indisponível", "Forecast unavailable"),
      icone: "horizonte",
      verso: {
        rotulo: t("Faixa de 80%", "80% range"),
        valor:
          prevista?.intervalo_inferior != null && prevista.intervalo_superior != null
            ? `${formatarPreco(prevista.intervalo_inferior)} – ${formatarPreco(prevista.intervalo_superior)}`
            : "—",
      },
    },
    {
      rotulo: t("Vendas em 7 dias", "Sales in 7 days"),
      valor: volume !== null ? formatarInteiro(volume) : "—",
      detalhe: t("liquidez no Mercado da Steam", "liquidity on the Steam Market"),
      icone: "volume",
      verso: { rotulo: t("Média por dia", "Daily average"), valor: volume !== null ? formatarInteiro(Math.round(volume / 7)) : "—" },
    },
  ];

  return (
    // Blocos de número: o rótulo em cima, o número grande e o detalhe embaixo.
    <dl data-tour="item-numeros" data-tv={t("Números", "Numbers")} className="grid grid-cols-2 gap-4 lg:col-span-7">
      {indicadores.map(({ rotulo, valor, detalhe, icone }) => (
        <div key={rotulo} className="bloco flex min-w-0 flex-col gap-3 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-2">
            <dt className="font-rotulo text-[12px] font-semibold tracking-[0.06em] text-suave">{rotulo}</dt>
            <span aria-hidden className="hidden size-8 shrink-0 place-items-center rounded-full bg-bloco-alto sm:grid">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--color-apagado)" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d={ICONES[icone]} />
              </svg>
            </span>
          </div>
          <dd className="titulo text-2xl leading-tight text-texto sm:text-3xl">{valor}</dd>
          <dd className="truncate font-mono text-[11px] text-apagado" title={detalhe}>
            {detalhe}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ResumoPeriodo({ pontos }: { pontos: PontoHistorico[] }) {
  const primeiro = pontos[0]!;
  const ultimo = pontos.at(-1)!;
  const volumeTotal = pontos.reduce((soma, ponto) => soma + ponto.volume, 0);

  const linhas: [string, ReactNode][] = [
    [t("Variação", "Change"), <Variacao valor={ultimo.preco / primeiro.preco - 1} />],
    [t("Vendas no período", "Sales in the period"), formatarInteiro(volumeTotal)],
    [t("Média por dia", "Daily average"), formatarInteiro(Math.round(volumeTotal / pontos.length))],
    [t("Dias sem venda", "Days without sales"), formatarInteiro(pontos.filter((ponto) => ponto.preenchido).length)],
  ];

  // Embaixo do gráfico: o mínimo e o máximo já estão escritos na linha; aqui vai o que ela não mostra.
  return (
    <div className="mt-6">
      <p className="font-mono text-[11px] text-apagado">
        {t(`No período: ${formatarData(primeiro.data)} a ${formatarData(ultimo.data)}`, `In the period: ${formatarData(primeiro.data)} to ${formatarData(ultimo.data)}`)}
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {linhas.map(([rotulo, valor]) => (
          <div key={rotulo} className="rounded-2xl bg-bloco-alto px-4 py-3">
            <dt className="text-xs text-suave">{rotulo}</dt>
            <dd className="mt-0.5 font-mono text-sm">{valor}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Aparece depois, sem segurar a página: a lista de movimentos é um pedido só, dividido com /movimentos. */
function AvisoMovimento({ item }: { item: ItemResumo }) {
  const movimentos = movimentosDoItem(useMovimentos().data?.itens, item.id, item.data_preco);
  if (movimentos.length === 0) return null;
  return (
    <div role="note" className="max-w-md space-y-1 text-xs text-suave">
      {movimentos.map((m) => (
        <p key={m.tipo}>
          <span className="text-texto">{oQueMudou(m)}.</span> {oNormal(m)}.
        </p>
      ))}
      {movimentos.some((m) => m.em_massa) && (
        <p>{t(`Muitos itens de ${jogoDoItem(item.appid)?.sigla ?? "Steam"} saíram do normal nesse dia.`, `Many ${jogoDoItem(item.appid)?.sigla ?? "Steam"} items left their normal range that day.`)}</p>
      )}
      <Link to="/movimentos" className="text-destaque hover:underline">{t("Ver movimentos fora do comum", "See unusual moves")}</Link>
    </div>
  );
}

function AvisoSemVenda({ dataUltimaVenda }: { dataUltimaVenda: string | null }) {
  return (
    <p role="note" className="max-w-md text-xs text-suave">
      {dataUltimaVenda
        ? t(
            `Ninguém vende este item desde ${formatarData(dataUltimaVenda)}. O preço mostrado é a última venda repetida, não o valor de hoje.`,
            `Nobody has sold this item since ${formatarData(dataUltimaVenda)}. The price shown is that last sale repeated, not today's value.`,
          )
        : t(
            "Não há venda registrada deste item. O preço mostrado não reflete negociação recente.",
            "There is no recorded sale of this item. The price shown doesn't reflect recent trading.",
          )}
    </p>
  );
}
