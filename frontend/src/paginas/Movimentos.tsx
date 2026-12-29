import { Link, useSearchParams } from "react-router";

import { type Movimento, type MovimentoEmMassa, type Movimentos as DadosMovimentos, useMovimentos } from "../api/movimentos";
import { Carregando, MensagemErro } from "../componentes/Basicos";
import { analiseDosMovimentos } from "../componentes/mascote/analise";
import { MascotesFixos } from "../componentes/mascote/MascotesFixos";
import { Sparkline } from "../componentes/Sparkline";
import { oNormal, oQueMudou } from "../componentes/TextoMovimento";
import { VitrineRaridade } from "../componentes/Vitrine";
import { formatarDataNumerica, formatarInteiro, formatarPreco } from "../lib/formato";
import { t, useIdioma } from "../lib/idioma";
import { JOGOS } from "../lib/jogos";
import { cortarEmMassa, filtrar, MAXIMO_EM_MASSA } from "../lib/movimentos";
import { corDaRaridade } from "../lib/raridade";
import { Abas, CabecalhoSecao } from "./inicio/ui";

const APPIDS = [440, 730];
const TIPOS = ["preco", "vendas"] as const;
type Tipo = (typeof TIPOS)[number];

const nomeDoTipo = (tipo: Tipo) => (tipo === "preco" ? t("Preço", "Price") : t("Vendas", "Sales"));

export function Movimentos() {
  useIdioma();
  const [parametros, setParametros] = useSearchParams();
  const jogo = APPIDS.find((a) => a === Number(parametros.get("jogo")));
  const tipo = TIPOS.find((opcao) => opcao === parametros.get("tipo"));
  const { data, isPending, isError, refetch } = useMovimentos();

  function mudar(nome: "jogo" | "tipo", valor: string) {
    const novos = new URLSearchParams(parametros);
    if (valor) novos.set(nome, valor);
    else novos.delete(nome);
    setParametros(novos, { replace: true });
  }

  const itens = cortarEmMassa(filtrar(data?.itens ?? [], { jogo, tipo }));
  const jogos = (data?.jogos ?? []).filter((j) => jogo === undefined || j.appid === jogo);
  const emMassa = filtrar(data?.em_massa ?? [], { jogo, tipo });

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-12 gap-4 pb-44">
      <section data-tv={t("Movimentos", "Moves")} className="bloco col-span-12 space-y-6 p-6 sm:p-8">
        <CabecalhoSecao
          nivel={1}
          titulo={t("Movimentos fora do comum", "Unusual moves")}
          texto={t(
            "Itens que mudaram de preço ou venderam muito além do que é normal para eles.",
            "Items whose price or sales went far beyond what's normal for them.",
          )}
        />
        <div data-tour="mov-filtros" className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <Abas
            rotulo={t("Jogo", "Game")}
            valor={jogo ?? 0}
            aoMudar={(j) => mudar("jogo", j ? String(j) : "")}
            className="bg-fundo!"
            opcoes={[{ valor: 0, rotulo: t("Todos", "All") }, ...APPIDS.map((a) => ({ valor: a, rotulo: JOGOS[a]!.sigla, titulo: JOGOS[a]!.nome }))]}
          />
          <Abas<Tipo | "">
            rotulo={t("O que mudou", "What changed")}
            valor={tipo ?? ""}
            aoMudar={(novo) => mudar("tipo", novo)}
            className="bg-fundo!"
            opcoes={[{ valor: "", rotulo: t("Tudo", "Everything") }, ...TIPOS.map((opcao) => ({ valor: opcao, rotulo: nomeDoTipo(opcao) }))]}
          />
        </div>
        {jogos.length > 0 && <DeQuando jogos={jogos} />}
      </section>

      {isPending ? (
        <div className="col-span-12 rounded-bloco border border-dashed border-bloco-borda">
          <Carregando texto={t("Comparando os itens…", "Comparing items…")} />
        </div>
      ) : isError ? (
        <div className="col-span-12 rounded-bloco border border-dashed border-bloco-borda pb-6 text-center">
          <MensagemErro titulo={t("Não foi possível carregar os movimentos.", "Couldn't load the moves.")} />
          <button type="button" onClick={() => void refetch()} className="text-sm text-destaque hover:underline">
            {t("Tentar novamente", "Try again")}
          </button>
        </div>
      ) : (
        <>
          {emMassa.map((m) => <AvisoEmMassa key={`${m.appid}-${m.tipo}-${m.data}`} movimento={m} />)}
          {itens.length === 0
            ? <EstadoVazio jogos={jogos} doFiltro={data.itens.length > 0} limpar={() => setParametros({}, { replace: true })} />
            : TIPOS.map((opcao) => {
                const doTipo = filtrar(itens, { tipo: opcao });
                return doTipo.length > 0 && <Lista key={opcao} tipo={opcao} itens={doTipo} jogos={jogos} />;
              })}
        </>
      )}

      <details className="bloco col-span-12 px-6 py-5 text-xs text-apagado sm:px-8">
        <summary className="cursor-pointer text-sm text-suave">{t("Como um item entra na lista", "How an item gets on the list")}</summary>
        <div className="mt-3 max-w-3xl space-y-2 leading-relaxed">
          <p>
            {t(
              "Cada item é comparado só com ele mesmo: o último dia completo contra os 90 dias anteriores. O normal é até onde ele foi em 95% desses dias. No preço, a mudança precisa ser de pelo menos 10% e muito maior que a oscilação do item. Nas vendas, de pelo menos o triplo de um dia típico do último mês.",
              "Each item is compared only with itself: the last complete day against the 90 days before. Normal is how far it went on 95% of those days. A price change must be at least 10% and much larger than the item's usual swing. Sales must be at least three times a typical day of the last month.",
            )}
          </p>
          <p>
            {t(
              "Ficam de fora os itens com menos de 5 vendas por dia, com menos de 30 dias de histórico ou com preço médio de até US$ 0,035, já colado no menor preço do mercado (US$ 0,03). A lista mostra o que já aconteceu. Ela não diz o motivo nem o que vem depois.",
              "Items with fewer than 5 sales a day, less than 30 days of history or an average price of up to US$ 0.035, right at the market's lowest price (US$ 0.03), are left out. The list shows what already happened. It doesn't say why, or what comes next.",
            )}
          </p>
        </div>
      </details>

      <MascotesFixos falas={analiseDosMovimentos(data)} />
    </div>
  );
}

type JogoComparado = DadosMovimentos["jogos"][number];

/** De que dia é a lista. Durante a coleta um jogo pode estar um dia à frente do outro. */
function DeQuando({ jogos }: { jogos: JogoComparado[] }) {
  const atrasado = jogos.some((j) => j.desatualizado);
  const umDiaSo = jogos.every((j) => j.data === jogos[0]!.data);
  const dias = umDiaSo ? formatarDataNumerica(jogos[0]!.data) : jogos.map((j) => `${formatarDataNumerica(j.data)} (${JOGOS[j.appid]?.sigla})`).join(t(" e ", " and "));
  const comparados = formatarInteiro(jogos.reduce((soma, j) => soma + j.avaliados, 0));
  return (
    <p role={atrasado ? "status" : undefined} className={`text-sm ${atrasado ? "text-amber-300" : "text-suave"}`}>
      {atrasado
        ? t(`A coleta de preços está atrasada: esta lista é de ${dias}, não de hoje.`, `Price updates are running late: this list is from ${dias}, not today.`)
        : t(`Preços até ${dias}. ${comparados} itens comparados.`, `Prices through ${dias}. ${comparados} items compared.`)}
    </p>
  );
}

function AvisoEmMassa({ movimento: m }: { movimento: MovimentoEmMassa }) {
  const jogo = JOGOS[m.appid]?.sigla ?? "";
  const dia = formatarDataNumerica(m.data);
  const itens = formatarInteiro(m.itens);
  const total = formatarInteiro(m.avaliados);
  const ocultos = m.itens - MAXIMO_EM_MASSA;
  return (
    <p role="status" className="bloco col-span-12 px-6 py-5 text-sm text-suave sm:px-8">
      {m.tipo === "preco"
        ? t(
            `Muitos itens mudaram no mesmo dia: em ${dia}, o preço de ${itens} dos ${total} itens de ${jogo} comparados saiu do normal.`,
            `Many items changed on the same day: on ${dia}, the price of ${itens} of the ${total} ${jogo} items compared left its normal range.`,
          )
        : t(
            `Muitos itens mudaram no mesmo dia: em ${dia}, as vendas de ${itens} dos ${total} itens de ${jogo} comparados saíram do normal.`,
            `Many items changed on the same day: on ${dia}, sales of ${itens} of the ${total} ${jogo} items compared left their normal range.`,
          )}
      {ocultos > 0 && (
        <>
          {" "}
          {t(
            `A lista mostra os ${MAXIMO_EM_MASSA} mais fora do comum; há mais ${formatarInteiro(ocultos)}.`,
            `The list shows the ${MAXIMO_EM_MASSA} most unusual; there are ${formatarInteiro(ocultos)} more.`,
          )}
        </>
      )}
    </p>
  );
}

/** `doFiltro`: há itens na lista completa, então o vazio é do filtro escolhido, não do dia. */
function EstadoVazio({ jogos, doFiltro, limpar }: { jogos: JogoComparado[]; doFiltro: boolean; limpar: () => void }) {
  const semDados = jogos.length === 0;
  return (
    <div className="col-span-12 flex flex-col items-center rounded-bloco border border-dashed border-bloco-borda px-4 pb-8">
      <MensagemErro
        titulo={
          semDados
            ? t("Ainda não há preços coletados.", "No prices collected yet.")
            : doFiltro
              ? t("Nada fora do comum neste filtro.", "Nothing unusual in this filter.")
              : t("Nada fora do comum no último dia.", "Nothing unusual on the last day.")
        }
        detalhe={semDados || doFiltro ? undefined : t("Nenhum item comparado mudou muito além do normal dele.", "No item compared went far beyond its normal range.")}
      />
      {doFiltro ? (
        <button type="button" onClick={limpar} className="text-sm text-destaque hover:underline">{t("Ver todos", "See all")}</button>
      ) : (
        <Link to="/itens" className="text-sm text-destaque hover:underline">{t("Explorar itens →", "Explore items →")}</Link>
      )}
    </div>
  );
}

function Lista({ tipo, itens, jogos }: { tipo: Tipo; itens: Movimento[]; jogos: JogoComparado[] }) {
  return (
    <section data-tour="mov-lista" data-tv={nomeDoTipo(tipo)} className="bloco col-span-12 min-w-0">
      <div className="p-6 pb-4 sm:px-8">
        <CabecalhoSecao
          titulo={nomeDoTipo(tipo)}
          extra={itens.length === 1 ? t("1 item", "1 item") : t(`${formatarInteiro(itens.length)} itens`, `${formatarInteiro(itens.length)} items`)}
        />
      </div>
      <ul className="divide-y divide-bloco-borda px-2 pb-2">
        {itens.map((m) => <Linha key={m.item_id} movimento={m} referencia={jogos.find((j) => j.appid === m.appid)?.data} />)}
      </ul>
    </section>
  );
}

function Linha({ movimento: m, referencia }: { movimento: Movimento; referencia: string | undefined }) {
  const vendas = m.tipo === "vendas";
  const cor = vendas ? "text-texto" : m.variacao > 0 ? "text-destaque" : "text-queda";
  const numeros = vendas
    ? t(`${formatarInteiro(m.depois)} vendas; um dia típico tem ${formatarInteiro(Math.round(m.antes))}`, `${formatarInteiro(m.depois)} sales; a typical day has ${formatarInteiro(Math.round(m.antes))}`)
    : t(`De ${formatarPreco(m.antes)} para ${formatarPreco(m.depois)}`, `From ${formatarPreco(m.antes)} to ${formatarPreco(m.depois)}`);
  return (
    <li className="group relative grid gap-x-6 gap-y-3 rounded-2xl px-3 py-4 transition-colors hover:bg-bloco-alto sm:px-6 lg:grid-cols-[minmax(0,1fr)_7rem_minmax(0,1fr)] lg:items-center">
      <div className="flex min-w-0 items-center gap-3">
        <VitrineRaridade cor={corDaRaridade(m)} className="h-12 w-16 shrink-0 rounded-xl">
          {m.icon_url ? (
            <img src={`${m.icon_url}/128fx128f`} alt="" draggable={false} className="absolute inset-0 size-full object-contain p-1.5 drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)]" />
          ) : (
            <span className="absolute inset-0 grid place-items-center font-mono text-xs text-apagado">{m.nome.slice(0, 2).toUpperCase()}</span>
          )}
        </VitrineRaridade>
        <div className="min-w-0">
          {/* A linha inteira é clicável. */}
          <Link to={`/itens/${m.item_id}`} className="block text-sm break-words after:absolute after:inset-0 group-hover:text-destaque">
            {m.nome}
          </Link>
          <p className="truncate text-xs text-apagado">
            {JOGOS[m.appid]?.sigla}
            {/* Item com a coleta um pouco atrás dos outros: o movimento é de outro dia. */}
            {m.data !== referencia && t(`, em ${formatarDataNumerica(m.data)}`, `, on ${formatarDataNumerica(m.data)}`)}
          </p>
        </div>
      </div>

      <div className="hidden lg:block">
        <Sparkline
          valores={m.serie}
          titulo={vendas ? t(`Vendas dos últimos ${m.serie.length} dias`, `Sales over the last ${m.serie.length} days`) : t(`Preço dos últimos ${m.serie.length} dias`, `Price over the last ${m.serie.length} days`)}
        />
      </div>

      <div className="min-w-0 space-y-1">
        <p className={`text-base ${cor}`}>{oQueMudou(m)}</p>
        <p className="font-mono text-xs text-texto">{numeros}</p>
        <p className="text-xs text-suave">{oNormal(m)}.</p>
      </div>
    </li>
  );
}
