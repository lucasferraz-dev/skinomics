import { useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";

import type { HorizontePrevisao } from "../api/itens";
import { type Placar as DadosPlacar, type PrevisaoConferida, useHistoricoConferido, usePlacar } from "../api/placar";
import { Carregando, MensagemErro, Rotulo } from "../componentes/Basicos";
import { ChaveirosDoItem } from "../componentes/chaveiro/Chaveiro";
import { categoriaDoItem, nomeDoTema } from "../componentes/chaveiro/temas";
import { GraficoConferido } from "../componentes/GraficoConferido";
import { GraficoRodadas, type MetricaPlacar } from "../componentes/GraficoRodadas";
import { analiseDoPlacar } from "../componentes/mascote/analise";
import { MascotesFixos } from "../componentes/mascote/MascotesFixos";
import { VitrineRaridade } from "../componentes/Vitrine";
import { formatarData, formatarDiaMes, formatarInteiro, formatarPreco, formatarVariacao } from "../lib/formato";
import { t, useIdioma } from "../lib/idioma";
import { JOGOS } from "../lib/jogos";
import { corDaRaridade } from "../lib/raridade";
import { Abas, CabecalhoSecao } from "./inicio/ui";

const HORIZONTES: HorizontePrevisao[] = [7, 15, 30];
const APPIDS = [440, 730];
// Três respostas possíveis (sobe, cai, fica): quem chuta acerta uma em três.
export const CHUTE = 1 / 3;
// Até 5 pontos do chute, para cima ou para baixo, conta como empate.
const EMPATE = 0.05;
const POR_VEZ = 15;

type Filtro = "todas" | "acertos" | "erros";

const porcento = (fracao: number) => `${Math.round(fracao * 100)}%`;
const chave = (c: PrevisaoConferida) => `${c.item_id}-${c.data_base}`;

export function Placar() {
  useIdioma();
  const [parametros, setParametros] = useSearchParams();
  const pedido = Number(parametros.get("horizonte"));
  const horizonte = HORIZONTES.find((h) => h === pedido) ?? 7;
  const jogo = APPIDS.find((a) => a === Number(parametros.get("jogo")));
  const { data, isPending, isError, refetch, isPlaceholderData } = usePlacar(horizonte, jogo);

  function mudar(h: HorizontePrevisao, j: number | undefined) {
    const novos = new URLSearchParams(parametros);
    novos.set("horizonte", String(h));
    if (j) novos.set("jogo", String(j));
    else novos.delete("jogo");
    setParametros(novos, { replace: true });
  }

  return (
    <div className="mx-auto grid max-w-6xl grid-cols-12 gap-4 pb-44">
      <section data-tv={t("Placar", "Scoreboard")} className="bloco col-span-12 space-y-6 p-6 sm:p-8">
        <CabecalhoSecao
          nivel={1}
          titulo={t("Placar", "Scoreboard")}
          texto={t("As previsões que já venceram, conferidas com o preço de verdade.", "Forecasts that already came due, checked against the real price.")}
        />
        <div data-tour="placar-filtros" className="flex flex-wrap items-center gap-x-10 gap-y-4">
          <Abas
            rotulo={t("Jogo", "Game")}
            valor={jogo ?? 0}
            aoMudar={(j) => mudar(horizonte, j || undefined)}
            className="bg-fundo!"
            opcoes={[{ valor: 0, rotulo: t("Todos", "All") }, ...APPIDS.map((a) => ({ valor: a, rotulo: JOGOS[a]!.sigla, titulo: JOGOS[a]!.nome }))]}
          />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-sm text-suave">{t("Previsões de", "Forecasts for")}</span>
            <Abas
              rotulo={t("Horizonte da previsão", "Forecast horizon")}
              valor={horizonte}
              aoMudar={(h) => mudar(h, jogo)}
              className="shrink-0 bg-fundo!"
              opcoes={HORIZONTES.map((h) => ({ valor: h, rotulo: t(`${h} dias`, `${h} days`) }))}
            />
          </div>
        </div>
      </section>

      {isPending ? (
        <div className="col-span-12 rounded-bloco border border-dashed border-bloco-borda">
          <Carregando texto={t("Conferindo previsões…", "Checking forecasts…")} />
        </div>
      ) : isError ? (
        <div className="col-span-12 rounded-bloco border border-dashed border-bloco-borda pb-6 text-center">
          <MensagemErro titulo={t("Não foi possível carregar o placar.", "Couldn't load the scoreboard.")} />
          <button type="button" onClick={() => void refetch()} className="text-sm text-destaque hover:underline">
            {t("Tentar novamente", "Try again")}
          </button>
        </div>
      ) : data.total === 0 ? (
        <div className="col-span-12 flex flex-col items-center rounded-bloco border border-dashed border-bloco-borda px-4 pb-8">
          <MensagemErro
            titulo={t("Nenhuma previsão venceu ainda neste cenário.", "No forecast has come due in this scenario yet.")}
            detalhe={t(`Uma previsão de ${horizonte} dias só é conferida ${horizonte} dias depois de feita.`, `A ${horizonte}-day forecast is only checked ${horizonte} days after it was made.`)}
          />
          {horizonte !== 7 && (
            <button type="button" onClick={() => mudar(7, jogo)} className="text-sm text-destaque hover:underline">
              {t("Ver as de 7 dias", "See the 7-day ones")}
            </button>
          )}
        </div>
      ) : (
        // Trocando de aba, o placar anterior fica apagado até o novo chegar, sem a página pular.
        <div className={`col-span-12 grid grid-cols-12 gap-4 transition-opacity ${isPlaceholderData ? "opacity-50" : ""}`}>
          <Veredito placar={data} horizonte={horizonte} />
          <Conferencia key={`${horizonte}-${jogo ?? 0}`} placar={data} horizonte={horizonte} />
        </div>
      )}

      <details className="bloco col-span-12 px-6 py-5 text-xs text-apagado sm:px-8">
        <summary className="cursor-pointer text-sm text-suave">{t("Como o placar é contado", "How the scoreboard is counted")}</summary>
        <div className="mt-3 max-w-3xl space-y-2 leading-relaxed">
          <p>
            {t(
              "Cada previsão diz se o preço sobe, cai ou fica; até 1% para cada lado conta como ficar, a mesma régua da leitura do modelo. Acertou quando o preço do dia-alvo foi para o mesmo lado. Chutando entre as três respostas, uma em três daria certo.",
              "Each forecast says whether the price goes up, down or stays; up to 1% either way counts as staying, the same rule as the model reading. It's a hit when the price on the target day went the same way. Guessing among the three answers, one in three would be right.",
            )}
          </p>
          <p>
            {t(
              "Itens a US$ 0,03, o menor preço do mercado, ficam de fora: dali o preço não tem para onde cair, e cada um seria um acerto de graça. Se um item teve duas previsões no mesmo dia, vale a última, que foi a que o site mostrou. Nenhum erro é tirado da conta.",
              "Items at US$ 0.03, the market's lowest price, are left out: the price can't fall from there, so each would be a free hit. If an item had two forecasts on the same day, the latest counts, since that's the one the site showed. No miss is left out.",
            )}
          </p>
        </div>
      </details>

      <MascotesFixos falas={analiseDoPlacar({ placar: data, horizonte })} />
    </div>
  );
}

function Numero({ valor, rotulo, cor }: { valor: string; rotulo: string; cor?: string }) {
  return (
    <div className="bloco col-span-6 flex flex-col-reverse justify-end gap-3 p-5 lg:col-span-3">
      <dt className="text-sm text-suave">{rotulo}</dt>
      <dd className="font-mono text-4xl leading-none" style={{ color: cor }}>{valor}</dd>
    </div>
  );
}

/** A resposta da página, no mesmo desenho do "Compro agora ou espero?" do item. */
function Veredito({ placar, horizonte }: { placar: DadosPlacar; horizonte: number }) {
  const taxa = placar.acertos_direcao / placar.total;
  const faixa = placar.com_faixa > 0 ? placar.dentro_da_faixa / placar.com_faixa : null;
  const [titulo, cor] =
    taxa > CHUTE + EMPATE
      ? [t("Acerta mais que o chute", "Beats guessing"), "var(--color-destaque)"]
      : taxa < CHUTE - EMPATE
        ? [t("Erra mais que o chute", "Worse than guessing"), "var(--color-queda)"]
        : [t("Empata com o chute", "Ties with guessing"), "var(--color-texto)"];
  return (
    <section data-tour="placar-taxa" data-tv={t("Resultado", "Result")} className="col-span-12 grid grid-cols-12 gap-4">
      <div className={`bloco col-span-12 space-y-2 p-6 sm:p-8 ${faixa !== null ? "lg:col-span-6" : "lg:col-span-9"}`}>
        <Rotulo destaque>{t("O modelo acerta?", "Is the model right?")}</Rotulo>
        <p className="titulo text-4xl leading-tight" style={{ color: cor }}>{titulo}</p>
        <p className="max-w-md text-suave">
          {t(
            `Das ${formatarInteiro(placar.total)} previsões de ${horizonte} dias que já venceram, ${formatarInteiro(placar.acertos_direcao)} acertaram se o preço subia, caía ou ficava.`,
            `Of the ${formatarInteiro(placar.total)} ${horizonte}-day forecasts already due, ${formatarInteiro(placar.acertos_direcao)} got right whether the price went up, down or stayed.`,
          )}
        </p>
        <p className="max-w-md text-sm text-suave">
          {t(
            "O preço que conta é a média dos dias em volta da data-alvo, que é o que a previsão promete.",
            "The price that counts is the average over the days around the target date, which is what the forecast promises.",
          )}
          {placar.com_movimento > 0 &&
            t(
              ` Contando só se subiu ou caiu, como no teste do treino: ${porcento(placar.acertos_movimento / placar.com_movimento)}.`,
              ` Counting only up or down, as in the training test: ${porcento(placar.acertos_movimento / placar.com_movimento)}.`,
            )}
          {placar.descartadas_base_corrigida > 0 &&
            t(
              ` ${formatarInteiro(placar.descartadas_base_corrigida)} previsões ficaram de fora porque foram feitas sobre um preço que a coleta corrigiu depois.`,
              ` ${formatarInteiro(placar.descartadas_base_corrigida)} forecasts are left out because they were made on a price the collection later corrected.`,
            )}
        </p>
      </div>
      <dl className="contents">
        <Numero valor={porcento(taxa)} cor={cor} rotulo={t(`acertaram a direção; no chute, ${porcento(CHUTE)}`, `got the direction; guessing, ${porcento(CHUTE)}`)} />
        {faixa !== null && <Numero valor={porcento(faixa)} rotulo={t("terminaram dentro da faixa de 80%", "ended inside the 80% range")} />}
      </dl>
    </section>
  );
}

/**
 * Gráfico das rodadas e uma previsão de perto lado a lado, como o gráfico e a previsão na página do
 * item; embaixo, a lista. Clicar numa linha da lista troca a previsão de perto.
 */
function Conferencia({ placar, horizonte }: { placar: DadosPlacar; horizonte: number }) {
  const [parametros, setParametros] = useSearchParams();
  const metrica: MetricaPlacar = parametros.get("medida") === "faixa" ? "faixa" : "direcao";
  function setMetrica(m: MetricaPlacar) {
    const novos = new URLSearchParams(parametros);
    if (m === "faixa") novos.set("medida", "faixa");
    else novos.delete("medida");
    setParametros(novos, { replace: true });
  }
  // Começa por um exemplo limpo: acertou a direção e ficou dentro da faixa, com o maior movimento até
  // 30% (um salto de 100% é exceção e ensinaria a ler o gráfico errado).
  const inicial = useMemo(() => {
    const movimento = (c: PrevisaoConferida) => Math.abs(c.preco_real / c.preco_base - 1);
    const nota = (c: PrevisaoConferida) =>
      Number(c.acertou_direcao) * 4 + Number(c.dentro_da_faixa === true) * 2 + Number(movimento(c) <= 0.3);
    return [...placar.conferidas].sort((a, b) => nota(b) - nota(a) || (movimento(b) <= 0.3 ? movimento(b) : 0) - (movimento(a) <= 0.3 ? movimento(a) : 0))[0];
  }, [placar.conferidas]);
  const [escolhida, setEscolhida] = useState<string | undefined>(inicial && chave(inicial));
  const conferida = placar.conferidas.find((c) => chave(c) === escolhida) ?? inicial;
  const detalhe = useRef<HTMLElement>(null);

  function escolher(c: PrevisaoConferida) {
    setEscolhida(chave(c));
    detalhe.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <>
      {placar.rodadas.length > 1 && (
        <section data-tour="placar-rodadas" data-tv={t("Rodada a rodada", "Round by round")} className="bloco col-span-12 min-w-0 p-6 sm:p-8">
          <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
            <Rotulo destaque>{t("Acerto por rodada", "Hit rate by round")}</Rotulo>
            <Abas
              rotulo={t("O que medir", "What to measure")}
              valor={metrica}
              aoMudar={setMetrica}
              className="bg-fundo!"
              opcoes={[
                { valor: "direcao", rotulo: t("direção", "direction") },
                { valor: "faixa", rotulo: t("faixa", "range") },
              ]}
            />
          </div>
          <GraficoRodadas placar={placar} metrica={metrica} />
        </section>
      )}

      {conferida && (
        <section ref={detalhe} data-tour="placar-detalhe" data-tv={t("Uma previsão de perto", "One forecast up close")} className="col-span-12 scroll-mt-28">
          <DePerto conferida={conferida} horizonte={horizonte} />
        </section>
      )}

      <ListaConferidas placar={placar} escolhida={conferida && chave(conferida)} aoEscolher={escolher} />
    </>
  );
}

function DePerto({ conferida, horizonte }: { conferida: PrevisaoConferida; horizonte: number }) {
  const historico = useHistoricoConferido(conferida);
  const acertou = conferida.acertou_direcao;
  const categoria = categoriaDoItem(conferida);
  const faixa = conferida.intervalo_inferior != null && conferida.intervalo_superior != null;

  return (
    <div className="grid grid-cols-12 gap-4">
      <div className="bloco col-span-12 min-w-0 p-6 sm:p-8 lg:col-span-8">
        <div className="mb-6">
          <Rotulo destaque>{t("Uma previsão de perto", "One forecast up close")}</Rotulo>
        </div>
        <div className="min-h-96">
          {historico.isPending ? (
            <Carregando texto={t("Carregando histórico…", "Loading history…")} />
          ) : historico.isError || !historico.data?.length ? (
            <MensagemErro titulo={t("Não foi possível carregar o histórico.", "Couldn't load the history.")} />
          ) : (
            <GraficoConferido conferida={conferida} pontos={historico.data} />
          )}
        </div>
      </div>

      <aside className="bloco col-span-12 space-y-6 p-2 pb-6 lg:col-span-4">
        <VitrineRaridade cor={corDaRaridade(conferida)} className="h-44">
          {conferida.icon_url ? (
            <img
              src={`${conferida.icon_url}/256fx256f`}
              alt=""
              draggable={false}
              className="absolute top-1/2 left-1/2 w-[42%] -translate-x-1/2 -translate-y-1/2 -rotate-12 drop-shadow-[0_14px_24px_rgba(0,0,0,0.7)]"
            />
          ) : (
            <span className="absolute inset-0 grid place-items-center font-mono text-3xl text-apagado">{conferida.nome.slice(0, 2).toUpperCase()}</span>
          )}
        </VitrineRaridade>
        <div className="min-w-0 px-4">
          <p className="line-clamp-2 text-sm leading-snug">{conferida.nome}</p>
          {categoria && <p className="truncate text-xs text-apagado">{nomeDoTema(categoria.nome)}</p>}
        </div>

        <div className="mx-4 space-y-2">
          <p className="titulo text-4xl leading-none" style={{ color: acertou ? "var(--color-destaque)" : "var(--color-queda)" }}>
            {acertou ? t("Acertou", "Hit") : t("Errou", "Missed")}
          </p>
          <p className="text-sm text-suave">{frase(conferida)}</p>
        </div>

        <dl className="mx-4 grid grid-cols-3 gap-3 font-mono text-sm">
          <div>
            <dt className="font-sans text-xs text-suave">{t("Era", "Was")}</dt>
            <dd className="mt-1">{formatarPreco(conferida.preco_base)}</dd>
          </div>
          <div>
            <dt className="font-sans text-xs text-suave">{t("Previsto", "Forecast")}</dt>
            <dd className="mt-1 text-destaque">{formatarPreco(conferida.preco_previsto)}</dd>
          </div>
          <div>
            <dt className="font-sans text-xs text-suave">{t("Foi (média)", "Ended (average)")}</dt>
            <dd className="mt-1" style={{ color: acertou ? "var(--color-destaque)" : "var(--color-queda)" }}>{formatarPreco(conferida.preco_real)}</dd>
          </div>
        </dl>

        <dl className="mx-4 grid grid-cols-2 gap-3">
          <div>
            <dt className="text-xs text-suave">{t("Data-base", "Base date")}</dt>
            <dd className="mt-1 font-mono text-xs">{formatarData(conferida.data_base)}</dd>
          </div>
          <div>
            <dt className="text-xs text-suave">{t(`Janela da média (+${horizonte} dias)`, `Averaging window (+${horizonte} days)`)}</dt>
            <dd className="mt-1 font-mono text-xs">{formatarDiaMes(conferida.janela_inicio)} – {formatarData(conferida.janela_fim)}</dd>
          </div>
        </dl>

        {faixa && (
          <p className="mx-4 text-sm text-suave">
            {conferida.dentro_da_faixa
              ? t(`Ficou dentro da faixa de 80%, de ${formatarPreco(conferida.intervalo_inferior!)} a ${formatarPreco(conferida.intervalo_superior!)}.`, `Stayed inside the 80% range, ${formatarPreco(conferida.intervalo_inferior!)} to ${formatarPreco(conferida.intervalo_superior!)}.`)
              : t(`Saiu da faixa de 80%, que ia de ${formatarPreco(conferida.intervalo_inferior!)} a ${formatarPreco(conferida.intervalo_superior!)}.`, `Left the 80% range, which went from ${formatarPreco(conferida.intervalo_inferior!)} to ${formatarPreco(conferida.intervalo_superior!)}.`)}
          </p>
        )}

        <Link to={`/itens/${conferida.item_id}?horizonte=${horizonte}`} className="mx-4 inline-block text-sm text-destaque underline-offset-4 hover:underline">
          {t("Abrir o item ↗", "Open the item ↗")}
        </Link>
      </aside>
    </div>
  );
}

const tamanho = (variacao: number) => formatarVariacao(Math.abs(variacao)).replace(/^[+-]/, "");

/** "Previu alta de 4% e o preço subiu 27%." A previsão e o que aconteceu, numa frase só. */
function frase(c: PrevisaoConferida): string {
  const prevista = c.preco_previsto / c.preco_base - 1;
  const real = c.preco_real / c.preco_base - 1;
  const previu =
    c.direcao_prevista > 0
      ? t(`Previu alta de ${tamanho(prevista)}`, `Forecast a ${tamanho(prevista)} rise`)
      : c.direcao_prevista < 0
        ? t(`Previu queda de ${tamanho(prevista)}`, `Forecast a ${tamanho(prevista)} drop`)
        : t("Previu preço parado", "Forecast a flat price");
  const foi =
    c.direcao_real > 0
      ? t(`o preço subiu ${tamanho(real)}`, `the price rose ${tamanho(real)}`)
      : c.direcao_real < 0
        ? t(`o preço caiu ${tamanho(real)}`, `the price fell ${tamanho(real)}`)
        : t("o preço ficou onde estava", "the price stayed put");
  return t(`${previu} e ${foi}.`, `${previu}; ${foi}.`);
}

function ListaConferidas({ placar, escolhida, aoEscolher }: { placar: DadosPlacar; escolhida?: string; aoEscolher: (c: PrevisaoConferida) => void }) {
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [quantas, setQuantas] = useState(POR_VEZ);
  const filtradas = placar.conferidas.filter((c) => filtro === "todas" || c.acertou_direcao === (filtro === "acertos"));
  const linhas = filtradas.slice(0, quantas);
  return (
    <section data-tv={t("Previsões conferidas", "Checked forecasts")} className="bloco col-span-12 min-w-0">
      <div className="p-6 pb-4 sm:px-8">
        <CabecalhoSecao
          titulo={t("Conferidas", "Checked")}
          extra={
            <Abas
              rotulo={t("Mostrar", "Show")}
              valor={filtro}
              aoMudar={(f) => {
                setFiltro(f);
                setQuantas(POR_VEZ);
              }}
              opcoes={[
                { valor: "todas", rotulo: t("todas", "all") },
                { valor: "acertos", rotulo: t("acertos", "hits") },
                { valor: "erros", rotulo: t("erros", "misses") },
              ]}
              className="bg-fundo!"
            />
          }
        />
      </div>
      <div data-tour="placar-lista">
        <div className="hidden grid-cols-[minmax(0,1fr)_5rem_7rem_7rem_7rem_7rem] items-center gap-4 border-y border-bloco-borda px-6 py-3 md:grid sm:px-8">
          <Rotulo>{t("Item", "Item")}</Rotulo>
          <Rotulo>{t("Alvo", "Target")}</Rotulo>
          <span className="text-right"><Rotulo>{t("Era", "Was")}</Rotulo></span>
          <span className="text-right"><Rotulo>{t("Previsto", "Forecast")}</Rotulo></span>
          <span className="text-right"><Rotulo>{t("Foi", "Ended")}</Rotulo></span>
          <Rotulo>{t("Resultado", "Result")}</Rotulo>
        </div>
        {linhas.length === 0 ? (
          <p className="px-6 py-8 text-sm text-suave sm:px-8">{t("Nada nesta seleção.", "Nothing in this selection.")}</p>
        ) : (
          <ol className="divide-y divide-bloco-borda px-2 pb-2">
            {linhas.map((c) => (
              <LinhaConferida key={chave(c)} c={c} ativa={chave(c) === escolhida} aoEscolher={() => aoEscolher(c)} />
            ))}
          </ol>
        )}
        {filtradas.length > quantas && (
          <div className="border-t border-bloco-borda py-4 text-center">
            <button type="button" onClick={() => setQuantas((n) => n + POR_VEZ)} className="rounded-xl px-3 py-1.5 font-mono text-xs text-suave transition-colors hover:bg-bloco-alto hover:text-destaque">
              {t(`Mostrar mais (${filtradas.length - quantas})`, `Show more (${filtradas.length - quantas})`)}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

const SETA: Record<number, string> = { 1: "↑", 0: "→", [-1]: "↓" };
const COR_SETA: Record<number, string> = { 1: "text-destaque", 0: "text-apagado", [-1]: "text-queda" };

function Resultado({ acertou }: { acertou: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 text-sm ${acertou ? "text-destaque" : "text-queda"}`}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={acertou ? "M5 12.5l4.5 4.5L19 7.5" : "M6.5 6.5l11 11M17.5 6.5l-11 11"} />
      </svg>
      {acertou ? t("Acertou", "Hit") : t("Errou", "Missed")}
    </span>
  );
}

/** A imagem do item pequena, no mesmo fundo de raridade (brilho, pontinhos e traço) das vitrines. */
function Miniatura({ c }: { c: PrevisaoConferida }) {
  return (
    <VitrineRaridade cor={corDaRaridade(c)} className="h-12 w-16 shrink-0 rounded-xl">
      {c.icon_url ? (
        <img src={`${c.icon_url}/128fx128f`} alt="" draggable={false} className="absolute inset-0 size-full object-contain p-1.5 drop-shadow-[0_4px_8px_rgba(0,0,0,0.6)]" />
      ) : (
        <span className="absolute inset-0 grid place-items-center font-mono text-xs text-apagado">{c.nome.slice(0, 2).toUpperCase()}</span>
      )}
    </VitrineRaridade>
  );
}

function LinhaConferida({ c, ativa, aoEscolher }: { c: PrevisaoConferida; ativa: boolean; aoEscolher: () => void }) {
  const categoria = categoriaDoItem(c);
  return (
    <li
      className={`group relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-3 rounded-2xl px-3 py-3.5 transition-colors hover:bg-bloco-alto sm:px-6 md:grid-cols-[minmax(0,1fr)_5rem_7rem_7rem_7rem_7rem] md:items-center md:gap-4 ${ativa ? "bg-bloco-alto" : ""}`}
    >
      <div className="relative flex min-w-0 items-center gap-3 sm:pr-24">
        <ChaveirosDoItem item={{ id: c.item_id, appid: c.appid, nome: c.nome }} tamanho="mini" direita="0.25rem" className="-top-4! hidden sm:block" />
        <Miniatura c={c} />
        <div className="min-w-0">
          {/* A linha inteira mostra esta previsão de perto, lá em cima. */}
          <button
            type="button"
            onClick={aoEscolher}
            aria-pressed={ativa}
            className={`block max-w-full truncate text-left text-sm after:absolute after:inset-0 group-hover:text-destaque ${ativa ? "text-destaque" : ""}`}
          >
            {c.nome}
          </button>
          <p className="truncate text-xs text-apagado">{categoria ? nomeDoTema(categoria.nome) : (JOGOS[c.appid]?.sigla ?? " ")}</p>
        </div>
      </div>

      <div className="md:order-last"><Resultado acertou={c.acertou_direcao} /></div>

      <dl className="col-span-2 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4 md:col-span-4 md:grid-cols-[5rem_7rem_7rem_7rem] md:gap-4">
        <div>
          <dt className="text-[11px] text-apagado md:sr-only">{t("Alvo", "Target")}</dt>
          <dd className="font-mono text-xs text-suave">{formatarDiaMes(c.data_alvo)}</dd>
        </div>
        <div className="md:text-right">
          <dt className="text-[11px] text-apagado md:sr-only">{t("Era", "Was")}</dt>
          <dd className="font-mono">{formatarPreco(c.preco_base)}</dd>
        </div>
        <div className="md:text-right">
          <dt className="text-[11px] text-apagado md:sr-only">{t("Previsto", "Forecast")}</dt>
          <dd className="font-mono">
            <span className={COR_SETA[c.direcao_prevista]} aria-hidden>{SETA[c.direcao_prevista]}</span> {formatarPreco(c.preco_previsto)}
          </dd>
        </div>
        <div className="md:text-right">
          <dt className="text-[11px] text-apagado md:sr-only">{t("Foi", "Ended")}</dt>
          <dd className="font-mono">
            <span className={COR_SETA[c.direcao_real]} aria-hidden>{SETA[c.direcao_real]}</span> {formatarPreco(c.preco_real)}
          </dd>
          <dd className="font-mono text-[11px] text-apagado">{formatarVariacao(c.preco_real / c.preco_base - 1)}</dd>
        </div>
      </dl>
    </li>
  );
}
