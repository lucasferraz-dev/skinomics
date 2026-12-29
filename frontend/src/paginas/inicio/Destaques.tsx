import { t } from "../../lib/idioma";
import { type ReactNode, useRef } from "react";
import { Link } from "react-router";

import { type ItemResumo, useHistorico, useCatalogo } from "../../api/itens";
import { useOportunidades } from "../../api/oportunidades";
import { Carregando, Variacao } from "../../componentes/Basicos";
import { VitrineRaridade } from "../../componentes/Vitrine";
import { podeDestacar } from "../../lib/oportunidades";
import { corDaRaridade } from "../../lib/raridade";
import { ChaveirosDoItem } from "../../componentes/chaveiro/Chaveiro";
import { Sparkline } from "../../componentes/Sparkline";
import { diasAntes, formatarInteiro, formatarPreco, formatarVariacao } from "../../lib/formato";
import { Medalha, type TipoMedalha } from "./Medalha";
import { CabecalhoSecao, Container } from "./ui";

// Abaixo disso a variação da semana vem de pouquíssimas vendas e não diz muito.
const VOLUME_MINIMO = 50;

const RISCO_EN = { baixo: "low", moderado: "moderate", alto: "high" } as const;
const COR_RISCO = { baixo: "text-destaque", moderado: "text-amber-300", alto: "text-queda" } as const;

type Base = {
  id: number;
  appid: number;
  nome: string;
  tipo: string | null;
  icon_url: string | null;
  raridade?: string | null;
  data_preco?: string | null;
};

/** Um "terminal" compacto: o motivo do destaque, o item, o preço, um dado e o gráfico de 30 dias. */
function TerminalItem({
  rotulo,
  item,
  preco,
  detalhe,
  rodape,
  semDados,
  medalha,
  chaveiros = true,
}: {
  chaveiros?: boolean;
  semDados?: string;
  medalha?: TipoMedalha;
  rotulo: string;
  item: Base | undefined;
  preco: number | null | undefined;
  detalhe: ReactNode;
  rodape: ReactNode;
}) {
  const inicio = item?.data_preco ? diasAntes(item.data_preco, 30) : diasAntes(new Date().toISOString().slice(0, 10), 30);
  const { data: pontos } = useHistorico(item?.id ?? 0, inicio, item !== undefined);
  const card = useRef<HTMLAnchorElement & HTMLDivElement>(null);

  const conteudo = item ? (
    <div className="flex flex-1 flex-col">
      <VitrineRaridade cor={corDaRaridade(item)} className="h-36">
        {item.icon_url ? (
          <img
            src={`${item.icon_url}/192fx192f`}
            alt=""
            loading="lazy"
            draggable={false}
            className="absolute inset-0 m-auto h-24 w-auto max-w-[70%] -rotate-6 object-contain drop-shadow-[0_14px_22px_rgba(0,0,0,0.7)] transition-transform duration-500 group-hover:-rotate-12 group-hover:scale-110"
          />
        ) : (
          <span className="absolute inset-0 grid place-items-center font-mono text-2xl text-apagado">{item.nome.slice(0, 2).toUpperCase()}</span>
        )}
        {medalha && <Medalha tipo={medalha} tamanho="pequena" className="absolute top-3 left-3 -rotate-[8deg]" />}
      </VitrineRaridade>
      <div className="flex flex-1 flex-col gap-3 px-2 pt-3 pb-1">
        <div className="min-w-0">
          <p className="truncate text-sm transition-colors group-hover:text-destaque">{item.nome}</p>
          <p className="truncate text-xs text-apagado">{item.tipo ?? " "}</p>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <p className="font-mono text-2xl">{preco != null ? formatarPreco(preco) : "—"}</p>
          <div className="font-mono text-xs">{detalhe}</div>
        </div>
        <Sparkline valores={pontos?.map((ponto) => ponto.preco) ?? []} largura={220} altura={40} />
        <p className="mt-auto font-mono text-[11px] text-apagado">{rodape}</p>
      </div>
    </div>
  ) : semDados ? (
    <p className="flex-1 px-2 py-3 text-sm leading-relaxed text-suave">{semDados}</p>
  ) : (
    <Carregando />
  );

  const cabecalho = (
    <div className="flex items-center justify-between gap-2 px-2 pt-1 pb-2.5">
      <span className="truncate rounded-lg bg-bloco-alto px-2.5 py-1 text-xs text-suave">{rotulo}</span>
      <span className="font-mono text-sm text-apagado transition-colors group-hover:text-destaque" aria-hidden>
        ↗
      </span>
    </div>
  );
  const classe = "group bloco flex min-w-0 flex-col p-2.5 transition-colors duration-300";

  return item ? (
    <div className="relative flex w-[82%] min-w-0 shrink-0 snap-start sm:w-auto">
      <Link ref={card} to={`/itens/${item.id}`} data-poleiro className={`${classe} w-full hover:border-destaque/35`}>
        {cabecalho}
        {conteudo}
      </Link>
      {/* Chaveiros do jogo e do tipo do item. Só com os quatro terminais lado a lado: em colunas
          empilhadas eles cairiam por cima do terminal de baixo. */}
      {chaveiros && <ChaveirosDoItem item={item} parede={card} direita="1rem" className="hidden lg:block" />}
    </div>
  ) : (
    <div data-poleiro className={`${classe} w-[82%] shrink-0 snap-start sm:w-auto ${semDados ? "border-dashed! border-[#3a413b]! bg-transparent!" : ""}`}>
      {cabecalho}
      {conteudo}
    </div>
  );
}

/**
 * Os destaques da semana (maior alta, maior queda, mais negociado e a melhor oportunidade que não repete
 * nenhum deles), calculados sobre o catálogo inteiro. Usa o mesmo pedido da landing e do Explorar.
 */
export function useDestaquesDaSemana() {
  const itens = useCatalogo().data?.itens ?? [];
  const { data: ranking, isError: semRanking } = useOportunidades(7, 1);
  const negociados = itens.filter((item) => item.variacao_7d != null && (item.volume_7d ?? 0) >= VOLUME_MINIMO);
  const porVariacao = [...negociados].sort((a, b) => b.variacao_7d! - a.variacao_7d!);
  const alta: ItemResumo | undefined = porVariacao[0];
  const queda: ItemResumo | undefined = porVariacao.at(-1);
  const maisNegociado: ItemResumo | undefined = [...itens].sort((a, b) => (b.volume_7d ?? 0) - (a.volume_7d ?? 0))[0];
  const jaMostrados = new Set([alta?.id, queda?.id, maisNegociado?.id]);
  // Só oportunidades com data-base recente: "até US$ X em 7 dias" sobre um preço velho engana.
  const atuais = ranking?.itens.filter((o) => !o.desatualizada) ?? [];
  const oportunidade = atuais.find((o) => !jaMostrados.has(o.item_id)) ?? atuais[0];
  const itemOportunidade = oportunidade && itens.find((item) => item.id === oportunidade.item_id);

  // A medalha de cada item em destaque, para os cards e linhas do Explorar e o detalhe do item.
  const medalhas = new Map<number, TipoMedalha>();
  if (oportunidade && podeDestacar(oportunidade)) medalhas.set(oportunidade.item_id, "margem");
  if (maisNegociado) medalhas.set(maisNegociado.id, "volume");
  if (queda) medalhas.set(queda.id, "queda");
  if (alta) medalhas.set(alta.id, "alta");

  return { itens, ranking, semRanking, alta, queda, maisNegociado, oportunidade, itemOportunidade, medalhas };
}

/**
 * Os quatro terminais de destaque. No celular, um carrossel horizontal (empilhados passariam de 1600 px);
 * a partir do sm, grade. Sem `chaveiros`, nada pende embaixo dos cards (no Explorar, cairiam nos filtros).
 */
export function TerminaisDestaque({ chaveiros = true, tour }: { chaveiros?: boolean; tour?: string }) {
  const { alta, queda, maisNegociado, ranking, semRanking, oportunidade, itemOportunidade } = useDestaquesDaSemana();

  const vendas = (item: ItemResumo | undefined) =>
    item?.volume_7d != null ? t(`${formatarInteiro(item.volume_7d)} vendas em 7 dias`, `${formatarInteiro(item.volume_7d)} sales in 7 days`) : t("Sem vendas registradas", "No recorded sales");

  return (
    <div data-tour={tour} className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
      <TerminalItem
        chaveiros={chaveiros}
        rotulo={t("Maior alta em 7 dias", "Biggest 7-day rise")}
        medalha="alta"
        item={alta}
        preco={alta?.preco_atual}
        detalhe={<Variacao valor={alta?.variacao_7d} />}
        rodape={vendas(alta)}
      />
      <TerminalItem
        chaveiros={chaveiros}
        rotulo={t("Maior queda em 7 dias", "Biggest 7-day drop")}
        medalha="queda"
        item={queda}
        preco={queda?.preco_atual}
        detalhe={<Variacao valor={queda?.variacao_7d} />}
        rodape={vendas(queda)}
      />
      <TerminalItem
        chaveiros={chaveiros}
        rotulo={t("Mais negociado", "Most traded")}
        medalha="volume"
        item={maisNegociado}
        preco={maisNegociado?.preco_atual}
        detalhe={<Variacao valor={maisNegociado?.variacao_7d} />}
        rodape={vendas(maisNegociado)}
      />
      <TerminalItem
        chaveiros={chaveiros}
        rotulo={t("Alta prevista no TF2", "TF2 forecast rise")}
        medalha={oportunidade && podeDestacar(oportunidade) ? "margem" : undefined}
        semDados={
          semRanking
            ? t("Não foi possível carregar o ranking.", "Couldn't load the ranking.")
            : ranking && !oportunidade
            ? ranking.motivo === "aguardando_previsoes"
              ? t(
                  "As previsões estão atrás dos preços de hoje. A próxima rodada sai depois da coleta de preços.",
                  "Forecasts are behind today's prices. The next round comes after the price update.",
                )
              : t("Nenhuma alta prevista confiável no TF2 agora.", "No reliable forecast rise in TF2 right now.")
            : undefined
        }
        item={
          oportunidade && {
            id: oportunidade.item_id,
            appid: itemOportunidade?.appid ?? 0,
            nome: oportunidade.nome,
            tipo: oportunidade.tipo,
            icon_url: oportunidade.icon_url,
            raridade: itemOportunidade?.raridade,
            data_preco: itemOportunidade?.data_preco,
          }
        }
        preco={oportunidade?.preco_atual}
        detalhe={
          oportunidade && (
            <span>
              <span className={podeDestacar(oportunidade) ? "text-destaque" : "text-texto"}>{formatarVariacao(oportunidade.margem_estimada)}</span>{" "}
              <span className="text-apagado">{t(`até ${formatarPreco(oportunidade.preco_previsto)} em 7 dias`, `up to ${formatarPreco(oportunidade.preco_previsto)} in 7 days`)}</span>
            </span>
          )
        }
        rodape={
          oportunidade ? (
            <span>
              {t("Risco", "Risk")} <span className={COR_RISCO[oportunidade.risco]}>{t(oportunidade.risco, RISCO_EN[oportunidade.risco])}</span>
              {!oportunidade.cobre_taxa && t(", não paga a taxa da Steam", ", doesn't cover the Steam fee")}
            </span>
          ) : (
            t("Sem oportunidade agora", "No opportunity right now")
          )
        }
      />
    </div>
  );
}

/** Seção de destaques: quatro terminais com os itens que mais se destacaram na semana. */
export function DestaquesDaSemana() {
  return (
    <section data-tv={t("Destaques da semana", "Weekly highlights")} data-tv-chave="destaques" className="pt-16 max-sm:overflow-x-clip sm:pt-24">
      <Container className="space-y-6">
        <CabecalhoSecao
          titulo={t("Quem mais se mexeu nos últimos 7 dias.", "What moved most in the last 7 days.")}
        />
        <TerminaisDestaque tour="destaques" />
      </Container>
    </section>
  );
}
