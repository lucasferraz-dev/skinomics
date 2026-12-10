import { useState } from "react";
import { Link, useSearchParams } from "react-router";

import type { HorizontePrevisao } from "../api/itens";
import { type Placar as DadosPlacar, type PrevisaoConferida, usePlacar } from "../api/placar";
import { Carregando, IconeItem, MensagemErro, Rotulo } from "../componentes/Basicos";
import { ChaveirosDoItem } from "../componentes/chaveiro/Chaveiro";
import { analiseDoPlacar } from "../componentes/mascote/analise";
import { MascotesFixos } from "../componentes/mascote/MascotesFixos";
import { formatarDiaMes, formatarInteiro, formatarPreco, formatarVariacao } from "../lib/formato";
import { t, useIdioma } from "../lib/idioma";
import { JOGOS } from "../lib/jogos";
import { LinhaIndicadores, type Indicador } from "./inicio/CardIndicador";
import { Abas, CabecalhoSecao } from "./inicio/ui";

const HORIZONTES: HorizontePrevisao[] = [7, 15, 30];
const APPIDS = [440, 730];
// Três respostas possíveis (sobe, cai, fica): quem chuta acerta uma em três.
export const CHUTE = 1 / 3;

type Filtro = "todas" | "acertos" | "erros";

export function Placar() {
  useIdioma();
  const [parametros, setParametros] = useSearchParams();
  const pedido = Number(parametros.get("horizonte"));
  const horizonte = HORIZONTES.find((h) => h === pedido) ?? 7;
  const jogo = APPIDS.find((a) => a === Number(parametros.get("jogo")));
  const { data, isPending, isError, refetch } = usePlacar(horizonte, jogo);

  function mudar(h: HorizontePrevisao, j: number | undefined) {
    setParametros(j ? { horizonte: String(h), jogo: String(j) } : { horizonte: String(h) });
  }

  return (
    <div className="mx-auto max-w-6xl space-y-14 pb-44">
      <section data-tv={t("Placar", "Scoreboard")} className="space-y-8">
        <CabecalhoSecao
          nivel={1}
          titulo={t("Placar", "Scoreboard")}
          texto={t(
            "As previsões que já venceram, conferidas com o preço que o item teve de verdade.",
            "Forecasts that already came due, checked against the price the item actually had.",
          )}
        />

        <div data-tour="placar-filtros" className="flex flex-wrap items-center gap-x-8 gap-y-4">
          <Abas
            rotulo={t("Jogo", "Game")}
            valor={jogo ?? 0}
            aoMudar={(j) => mudar(horizonte, j || undefined)}
            opcoes={[{ valor: 0, rotulo: t("Todos", "All") }, ...APPIDS.map((a) => ({ valor: a, rotulo: JOGOS[a]!.sigla, titulo: JOGOS[a]!.nome }))]}
          />
          <div className="flex items-center gap-4">
            <span className="text-sm text-suave">{t("Previsões de", "Forecasts for")}</span>
            <Abas
              rotulo={t("Horizonte da previsão", "Forecast horizon")}
              valor={horizonte}
              aoMudar={(h) => mudar(h, jogo)}
              opcoes={HORIZONTES.map((h) => ({ valor: h, rotulo: t(`${h} dias`, `${h} days`) }))}
            />
          </div>
        </div>
      </section>

      {isPending ? (
        <Carregando texto={t("Conferindo previsões…", "Checking forecasts…")} />
      ) : isError ? (
        <div className="pb-6 text-center">
          <MensagemErro titulo={t("Não foi possível carregar o placar.", "Couldn't load the scoreboard.")} />
          <button type="button" onClick={() => void refetch()} className="text-sm text-destaque hover:underline">
            {t("Tentar novamente", "Try again")}
          </button>
        </div>
      ) : data.total === 0 ? (
        <div className="flex flex-col items-center pb-8">
          <MensagemErro
            titulo={t("Nenhuma previsão venceu ainda neste cenário.", "No forecast has come due in this scenario yet.")}
            detalhe={t(`Uma previsão de ${horizonte} dias só entra aqui ${horizonte} dias depois de feita.`, `A ${horizonte}-day forecast only shows up here ${horizonte} days after it was made.`)}
          />
          {horizonte !== 7 && (
            <button type="button" onClick={() => mudar(7, jogo)} className="text-sm text-destaque hover:underline">
              {t("Ver as de 7 dias", "See the 7-day ones")}
            </button>
          )}
        </div>
      ) : (
        <>
          <Resultado placar={data} />
          <Rodadas placar={data} />
          <ListaConferidas placar={data} horizonte={horizonte} />
        </>
      )}

      <section data-tv={t("Como contamos", "How we count")} className="max-w-3xl space-y-3 text-sm text-suave">
        <h2 className="text-base text-texto">{t("Como contamos", "How we count")}</h2>
        <p>
          {t(
            "Cada previsão diz se o preço sobe, cai ou fica (variação de até 1% conta como ficar). Acerto é quando o preço do dia-alvo foi para o mesmo lado. Itens a US$ 0,03, o piso do mercado, ficam de fora: dali o preço não tem para onde cair, e seria acerto de graça. Erros aparecem junto com os acertos.",
            "Each forecast says whether the price goes up, down or stays (a change of up to 1% counts as staying). A hit is when the price on the target day went the same way. Items at US$ 0.03, the market floor, are left out: the price can't fall from there, so it would be a free hit. Misses are listed alongside the hits.",
          )}
        </p>
      </section>

      <MascotesFixos falas={analiseDoPlacar({ placar: data, horizonte })} />
    </div>
  );
}

function Resultado({ placar }: { placar: DadosPlacar }) {
  const taxa = placar.acertos_direcao / placar.total;
  const faixa = placar.com_faixa > 0 ? placar.dentro_da_faixa / placar.com_faixa : null;
  const indicadores: Indicador[] = [
    {
      rotulo: t("Conferidas", "Checked"),
      valor: formatarInteiro(placar.total),
      detalhe: t(`em ${placar.rodadas.length} rodadas`, `over ${placar.rodadas.length} rounds`),
      icone: "calendario",
      verso: { rotulo: "", valor: "" },
    },
    {
      rotulo: t("Acertos", "Hits"),
      valor: formatarInteiro(placar.acertos_direcao),
      detalhe: t(`${formatarInteiro(placar.total - placar.acertos_direcao)} erros`, `${formatarInteiro(placar.total - placar.acertos_direcao)} misses`),
      icone: "oportunidade",
      verso: { rotulo: "", valor: "" },
    },
    {
      rotulo: t("Dentro da faixa", "Inside the range"),
      valor: faixa === null ? "—" : `${Math.round(faixa * 100)}%`,
      detalhe: t("a faixa promete 80%", "the range promises 80%"),
      icone: "volume",
      verso: { rotulo: "", valor: "" },
    },
  ];
  return (
    <section data-tv={t("Resultado", "Result")} className="space-y-8">
      <div data-tour="placar-taxa" className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <span className={`titulo text-7xl leading-none sm:text-8xl ${taxa > CHUTE ? "text-destaque" : "text-queda"}`}>
          {Math.round(taxa * 100)}%
        </span>
        <p className="max-w-sm pb-2 text-suave">
          {t(
            `acertaram se o preço subia, caía ou ficava. Chutando, daria ${Math.round(CHUTE * 100)}%.`,
            `got right whether the price went up, down or stayed. Guessing would get ${Math.round(CHUTE * 100)}%.`,
          )}
        </p>
      </div>
      <LinhaIndicadores data-tour="placar-numeros" indicadores={indicadores} />
    </section>
  );
}

/** Uma barra por rodada (o dia em que as previsões foram feitas), com a linha do chute atrás. */
function Rodadas({ placar }: { placar: DadosPlacar }) {
  if (placar.rodadas.length < 2) return null;
  return (
    <section data-tv={t("Rodadas", "Rounds")} data-tour="placar-rodadas" className="space-y-4">
      <CabecalhoSecao titulo={t("Rodada a rodada", "Round by round")} extra={t("acertos de cada dia de previsão", "hits for each forecast day")} />
      <div>
        <ol className="flex items-end gap-2 overflow-x-auto">
          {placar.rodadas.map((r) => {
            const taxa = r.acertos / r.total;
            return (
              <li key={r.data_base} className="flex min-w-10 flex-1 flex-col items-center gap-1" title={t(`${r.acertos} de ${r.total}`, `${r.acertos} of ${r.total}`)}>
                <span className="font-mono text-[11px] text-suave">{Math.round(taxa * 100)}%</span>
                <div className="relative flex h-32 w-full items-end">
                  <div aria-hidden className="absolute -inset-x-1 border-t border-dashed border-apagado/60" style={{ bottom: `${CHUTE * 100}%` }} />
                  <div className={`w-full rounded-t-sm ${taxa > CHUTE ? "bg-destaque/80" : "bg-queda/80"}`} style={{ height: `${Math.max(taxa * 100, 2)}%` }} />
                </div>
                <span className="font-mono text-[10px] text-apagado">{formatarDiaMes(r.data_base)}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <p className="font-mono text-[11px] text-apagado">{t("Tracejado: o chute, 33%.", "Dashed: guessing, 33%.")}</p>
    </section>
  );
}

function ListaConferidas({ placar, horizonte }: { placar: DadosPlacar; horizonte: number }) {
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const linhas = placar.conferidas.filter((c) => filtro === "todas" || c.acertou_direcao === (filtro === "acertos"));
  return (
    <section data-tv={t("Previsões conferidas", "Checked forecasts")} className="space-y-6">
      <CabecalhoSecao
        titulo={t("As mais recentes", "The most recent")}
        extra={
          <Abas
            data-tour="placar-filtro-lista"
            rotulo={t("Mostrar", "Show")}
            valor={filtro}
            aoMudar={setFiltro}
            opcoes={[
              { valor: "todas", rotulo: t("Todas", "All") },
              { valor: "acertos", rotulo: t("Acertos", "Hits") },
              { valor: "erros", rotulo: t("Erros", "Misses") },
            ]}
          />
        }
      />
      <div data-tour="placar-lista">
        <div className="hidden grid-cols-[minmax(0,1fr)_6rem_7rem_7rem_7rem_3rem] items-center gap-4 border-b border-borda px-4 pb-3 md:grid">
          <Rotulo>{t("Item", "Item")}</Rotulo>
          <Rotulo>{t("Dia", "Day")}</Rotulo>
          <span className="text-right"><Rotulo>{t("Era", "Was")}</Rotulo></span>
          <span className="text-right"><Rotulo>{t("Previsto", "Forecast")}</Rotulo></span>
          <span className="text-right"><Rotulo>{t("Foi", "Ended")}</Rotulo></span>
          <span className="sr-only">{t("Acertou", "Hit")}</span>
        </div>
        {linhas.length === 0 ? (
          <p className="px-4 py-8 text-sm text-suave">{t("Nada nesta seleção.", "Nothing in this selection.")}</p>
        ) : (
          <ol className="divide-y divide-borda/60">
            {linhas.map((c) => (
              <LinhaConferida key={`${c.item_id}-${c.data_base}`} c={c} horizonte={horizonte} />
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

const SETA = { 1: "↑", 0: "→", [-1]: "↓" } as Record<number, string>;
const COR = { 1: "text-destaque", 0: "text-suave", [-1]: "text-queda" } as Record<number, string>;

function LinhaConferida({ c, horizonte }: { c: PrevisaoConferida; horizonte: number }) {
  return (
    <li className="group relative grid grid-cols-[minmax(0,1fr)_2rem] gap-x-3 gap-y-3 px-4 py-4 transition-colors hover:bg-painel-alto md:grid-cols-[minmax(0,1fr)_6rem_7rem_7rem_7rem_3rem] md:items-center md:gap-4">
      <div className="relative flex min-w-0 items-center gap-3 sm:pr-24">
        <ChaveirosDoItem item={{ id: c.item_id, appid: c.appid, nome: c.nome }} tamanho="mini" direita="0.25rem" className="-top-4! hidden sm:block" />
        <IconeItem url={c.icon_url} nome={c.nome} />
        <Link to={`/itens/${c.item_id}?horizonte=${horizonte}`} className="block min-w-0 truncate text-sm after:absolute after:inset-0 group-hover:text-destaque">
          {c.nome}
        </Link>
      </div>

      <span
        className={`row-start-1 self-center text-right font-mono text-lg md:col-start-6 ${c.acertou_direcao ? "text-destaque" : "text-queda"}`}
        aria-label={c.acertou_direcao ? t("Acertou", "Hit") : t("Errou", "Missed")}
        title={c.acertou_direcao ? t("Acertou", "Hit") : t("Errou", "Missed")}
      >
        {c.acertou_direcao ? "✓" : "✗"}
      </span>

      <dl className="col-span-2 grid grid-cols-4 gap-3 text-sm md:col-span-4 md:col-start-2 md:row-start-1 md:grid-cols-[6rem_7rem_7rem_7rem] md:gap-4">
        <div>
          <dt className="text-[11px] text-apagado md:sr-only">{t("Dia", "Day")}</dt>
          <dd className="font-mono text-xs text-suave">{formatarDiaMes(c.data_alvo)}</dd>
        </div>
        <div className="md:text-right">
          <dt className="text-[11px] text-apagado md:sr-only">{t("Era", "Was")}</dt>
          <dd className="font-mono">{formatarPreco(c.preco_base)}</dd>
        </div>
        <div className="md:text-right">
          <dt className="text-[11px] text-apagado md:sr-only">{t("Previsto", "Forecast")}</dt>
          <dd className="font-mono">
            <span className={COR[c.direcao_prevista]}>{SETA[c.direcao_prevista]}</span> {formatarPreco(c.preco_previsto)}
          </dd>
        </div>
        <div className="md:text-right">
          <dt className="text-[11px] text-apagado md:sr-only">{t("Foi", "Ended")}</dt>
          <dd className="font-mono">
            <span className={COR[c.direcao_real]}>{SETA[c.direcao_real]}</span> {formatarPreco(c.preco_real)}
          </dd>
          <dd className="font-mono text-[11px] text-apagado">{formatarVariacao(c.preco_real / c.preco_base - 1)}</dd>
        </div>
      </dl>
    </li>
  );
}
