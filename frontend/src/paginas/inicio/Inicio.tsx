import { t, useIdioma } from "../../lib/idioma";
import { VitrineRaridade } from "../../componentes/Vitrine";
import { corDaRaridade } from "../../lib/raridade";
import { useRef } from "react";
import { Link } from "react-router";

import { useCatalogo } from "../../api/itens";
import { useAtrasoDasPrevisoes, useOportunidades } from "../../api/oportunidades";
import { Rotulo, Variacao } from "../../componentes/Basicos";
import { Cabecalho } from "../../componentes/Cabecalho";
import { Logo } from "../../componentes/Logo";
import { ChaveirosDoItem } from "../../componentes/chaveiro/Chaveiro";
import { Mascote } from "../../componentes/mascote/Mascote";
import { formatarDataNumerica, formatarInteiro, formatarPreco, formatarVariacao } from "../../lib/formato";
import { ItemGiravel } from "../../componentes/ItemGiravel";
import { CardIndicador, type Indicador } from "./CardIndicador";
import { Medalha } from "./Medalha";
import { useItemVitrine } from "./dados";
import { PreviaDaPlataforma, Radar } from "./SecoesDados";
import { DestaquesDaSemana } from "./Destaques";
import { Faq, FluxoSimples, Transparencia } from "./SecoesInstitucionais";
import { BotaoPrimario, BotaoSecundario, Container } from "./ui";
import { jogoDoItem } from "../../lib/jogos";

export function Inicio() {
  // Assina o idioma: ao trocar, a página inteira redesenha com os textos novos, sem remontar nada.
  useIdioma();
  return (
    <div className="relative min-h-dvh">
      <Cabecalho landing />
      <main>
        <Hero />
        <Destaques />
        <PreviaDaPlataforma />
        <Radar />
        <FluxoSimples />
        <DestaquesDaSemana />
        <Transparencia />
        <Faq />
      </main>
      <Rodape />
      <Mascote />
      <Mascote especie="coruja" />
    </div>
  );
}

function Hero() {
  return (
    <section data-tv={t("Início", "Home")} data-tv-chave="inicio">
      <Container className="grid gap-4 pt-4 sm:pt-6 lg:grid-cols-12">
        <div className="bloco flex flex-col justify-between gap-8 p-5 sm:p-10 lg:col-span-7 lg:p-12">
          <span className="self-start rounded-xl bg-bloco-alto px-3.5 py-2 text-sm text-destaque">
            {t("Preços e previsões de itens do Mercado da Steam", "Steam Market item prices and forecasts")}
          </span>
          <div className="space-y-6">
            <h1 data-poleiro="texto" className="text-[2.2rem] leading-[0.98] titulo sm:text-6xl lg:text-[3.4rem] xl:text-[4rem]">
              {t("O preço de hoje.", "Today's price.")}
              <br />
              {t("O de daqui a", "The price in")} <span className="whitespace-nowrap text-destaque">{t("30 dias.", "30 days.")}</span>
            </h1>
            <p className="max-w-lg text-lg leading-relaxed text-suave">
              {t(
                "Histórico diário do Mercado da Steam e previsões de preço para 7, 15 e 30 dias, cada uma com a faixa onde o preço deve ficar.",
                "Daily Steam Market history and price forecasts for 7, 15 and 30 days, each with the range where the price should land.",
              )}
            </p>
          </div>
          <div className="space-y-5">
            <div className="flex flex-wrap gap-3">
              <BotaoPrimario para="/itens">{t("Ver os itens", "Browse items")}</BotaoPrimario>
              <BotaoSecundario
                href="#plataforma"
                icone={
                  <span aria-hidden className="transition-transform duration-300 group-hover/botao:translate-y-0.5">
                    ↓
                  </span>
                }
              >
                {t("Ver demonstração", "See demo")}
              </BotaoSecundario>
            </div>
            <p className="flex items-center gap-2 text-xs text-apagado">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z" />
              </svg>
              {t("Previsões são estimativas, não recomendação de investimento.", "Forecasts are estimates, not investment advice.")}
            </p>
          </div>
        </div>
        <VitrineHero />
      </Container>
    </section>
  );
}

/** Gráfico de área do item da vitrine: ocupa a largura do bloco. Verde se subiu no período, coral se caiu. */
function AreaPreco({ valores }: { valores: number[] }) {
  if (valores.length < 2) return <div className="h-16" aria-hidden />;
  const largura = 560;
  const altura = 120;
  const minimo = Math.min(...valores);
  const amplitude = Math.max(...valores) - minimo || 1;
  const pontos = valores.map((valor, i) => {
    const x = (i / (valores.length - 1)) * largura;
    const y = 4 + (1 - (valor - minimo) / amplitude) * (altura - 8);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const cor = valores.at(-1)! >= valores[0]! ? "var(--color-destaque)" : "var(--color-queda)";
  return (
    <svg viewBox={`0 0 ${largura} ${altura}`} preserveAspectRatio="none" className="block h-16 w-full sm:h-20" aria-hidden>
      <polygon points={`0,${altura} ${pontos.join(" ")} ${largura},${altura}`} fill={cor} fillOpacity={0.08} />
      <polyline points={pontos.join(" ")} fill="none" stroke={cor} strokeWidth={2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function VitrineHero() {
  const { item, pontos, motivo, tipoMotivo, trocar } = useItemVitrine(30);
  const card = useRef<HTMLDivElement>(null);
  const cor = item ? corDaRaridade(item) : "#5c635d";
  const jogo = jogoDoItem(item?.appid);

  return (
    <div className="flex min-w-0 flex-col lg:col-span-5">
      <div data-tour="vitrine-area" className="relative flex flex-1 flex-col">
        <div ref={card} data-poleiro data-tour="vitrine" className="bloco relative flex flex-1 select-none flex-col p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3 px-1">
            <span className="truncate rounded-xl bg-destaque/14 px-3 py-1.5 text-[13px] font-semibold text-destaque">
              {motivo ?? t("Carregando…", "Loading…")}
            </span>
            {jogo && (
              <span className="flex shrink-0 items-center gap-1.5 text-[13px] text-suave">
                <span aria-hidden className="size-2 rounded-full" style={{ background: cor }} />
                {jogo.sigla}
                {item?.tipo && <span className="hidden sm:inline"> · {item.tipo}</span>}
              </span>
            )}
          </div>

          <VitrineRaridade key={`vitrine-${item?.id}`} cor={cor} forte className="mt-4 aspect-[16/10] sm:aspect-auto sm:h-60 lg:min-h-56 lg:flex-1">
            {item?.icon_url && (
              <ItemGiravel
                key={`imagem-${item.id}`}
                src={`${item.icon_url}/360fx360f`}
                alt={item.nome}
                className="absolute inset-x-[18%] top-[10%] bottom-[12%] transition duration-500 starting:scale-90 starting:opacity-0"
              />
            )}
            {/* Medalha do motivo do destaque; entra com um "pop" a cada troca de item */}
            {item && tipoMotivo && (
              <Medalha key={`medalha-${item.id}`} tipo={tipoMotivo} className="absolute top-2 left-3 z-10 -rotate-[8deg]" />
            )}
            <BotaoSecundario
              aoClicar={trocar}
              tamanho="sm"
              className="absolute! top-3 right-3 z-10 bg-black/50 backdrop-blur"
              icone={
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                  className="transition-transform duration-300 group-hover/botao:rotate-180"
                >
                  <path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" />
                </svg>
              }
            >
              {t("Outro item", "Another item")}
            </BotaoSecundario>
          </VitrineRaridade>

          <div className="mt-4 px-1">
            {item ? (
              <Link to={`/itens/${item.id}`} className="block truncate text-[17px] text-texto/90 hover:text-destaque">
                {item.nome}
              </Link>
            ) : (
              <span className="text-[17px] text-suave">{t("Carregando…", "Loading…")}</span>
            )}
            <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-4">
              <p className="font-mono text-3xl sm:text-4xl">{item?.preco_atual != null ? formatarPreco(item.preco_atual) : "—"}</p>
              <p className="font-mono text-base">
                <Variacao valor={item?.variacao_7d} /> <span className="text-sm text-apagado">{t("em 7 dias", "in 7 days")}</span>
              </p>
            </div>
          </div>
          <div className="mt-3">
            <AreaPreco valores={pontos?.map((ponto) => ponto.preco) ?? []} />
          </div>
        </div>
        {/* Chaveiros do item (o que ele é, evento e qualidade), pendurados embaixo do card, que é parede para eles */}
        <ChaveirosDoItem item={item} parede={card} direita="1.5rem" />
      </div>
      {/* No celular, espaço para os chaveiros pendurados, que senão cairiam sobre os adesivos de baixo */}
      <div aria-hidden className="h-24 sm:hidden" />
      {/* No celular os chaveiros pendem justamente sobre esta legenda; ela só aparece do sm em diante. */}
      <p className="mt-3 hidden px-2 sm:block">
        <Rotulo>{t("Cotação real do Mercado da Steam, em US$", "Real Steam Market price, in US$")}</Rotulo>
      </p>
    </div>
  );
}

/** Cards logo abaixo do hero: números reais da base, iguais para todos os itens. */
function Destaques() {
  // A mesma lista completa que a vitrine e os destaques já pedem (um pedido só para a landing toda).
  const itens = useCatalogo().data;
  const todos = itens?.itens ?? [];
  const oportunidades = useOportunidades(7, 1).data;
  // O dia mais recente com preço no catálogo (o primeiro item da lista pode ser de um jogo com a coleta parada).
  const dataCotacao = todos.reduce<string | undefined>((maior, item) => (item.data_preco && (!maior || item.data_preco > maior) ? item.data_preco : maior), undefined);
  // Ranking vazio porque as previsões ficaram para trás dos preços: o adesivo diz isso, não "0".
  const atrasadas = oportunidades?.motivo === "aguardando_previsoes";
  const atraso = useAtrasoDasPrevisoes(atrasadas);
  const dataPrevisoes = oportunidades?.data_base ?? atraso.dataPrevisao;
  const melhor = oportunidades?.itens[0];
  const vendas = todos.reduce((soma, item) => soma + (item.volume_7d ?? 0), 0);
  const subiram = todos.filter((item) => (item.variacao_7d ?? 0) > 0).length;

  const indicadores: Indicador[] = [
    {
      rotulo: t("Itens monitorados", "Items tracked"),
      valor: itens?.total ?? "—",
      detalhe: t("no Mercado da Steam", "on the Steam Market"),
      icone: "itens",
      verso: { rotulo: t("Vendas somadas em 7 dias", "Total sales in 7 days"), valor: todos.length ? formatarInteiro(vendas) : "—" },
    },
    {
      rotulo: t("Última cotação", "Last quote"),
      valor: dataCotacao ? formatarDataNumerica(dataCotacao) : "—",
      detalhe: t("um preço por item por dia", "one price per item per day"),
      icone: "calendario",
      verso: { rotulo: t("Subiram na semana", "Rose this week"), valor: todos.length ? t(`${subiram} de ${todos.length} itens`, `${subiram} of ${todos.length} items`) : "—" },
    },
    {
      rotulo: t("Oportunidades em 7 dias", "7-day opportunities"),
      valor: atrasadas ? t("Em espera", "On hold") : (oportunidades?.total ?? "—"),
      detalhe: atrasadas
        ? t("previsões atrás dos preços", "forecasts behind prices")
        : t("com margem prevista positiva", "with a positive forecast margin"),
      icone: "oportunidade",
      para: "/oportunidades",
      espera: atrasadas,
      verso: atrasadas
        ? { rotulo: t("Últimas previsões", "Latest forecasts"), valor: atraso.dataPrevisao ? formatarDataNumerica(atraso.dataPrevisao) : "—" }
        : {
            rotulo: t("Melhor margem prevista", "Best forecast margin"),
            valor: melhor ? formatarVariacao(melhor.margem_estimada) : "—",
            extra: melhor?.nome,
          },
    },
    {
      rotulo: t("Horizontes", "Horizons"),
      valor: t("7, 15 e 30", "7, 15 and 30"),
      detalhe: t("dias, com faixa de 80%", "days, with an 80% range"),
      icone: "horizonte",
      verso: {
        rotulo: t("Previsões com base em", "Forecasts based on"),
        valor: dataPrevisoes ? formatarDataNumerica(dataPrevisoes) : "—",
      },
    },
  ];

  return (
    // overflow-x-clip: a camada da aba dobrada dos adesivos é maior que eles e não pode alargar a página.
    <section data-tour="adesivos" className="overflow-x-clip">
      <Container className="grid grid-cols-1 gap-4 pt-4 sm:grid-cols-2 lg:grid-cols-4">
        {indicadores.map((indicador) => (
          <CardIndicador key={indicador.rotulo} {...indicador} />
        ))}
      </Container>
    </section>
  );
}

function Rodape() {
  return (
    <footer>
      <Container className="pb-6">
        <div className="bloco flex flex-wrap items-center justify-between gap-4 px-6 py-6 text-xs text-apagado sm:px-8">
          <Logo />
          <p>{t("Não afiliado à Valve nem à Steam.", "Not affiliated with Valve or Steam.")}</p>
        </div>
      </Container>
    </footer>
  );
}
