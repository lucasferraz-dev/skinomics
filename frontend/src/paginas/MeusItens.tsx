import { type ReactNode, type Ref, useRef, useState } from "react";
import { Link } from "react-router";

import { useUsuario } from "../api/auth";
import type { ItemResumo } from "../api/itens";
import { type Posicao, type TotaisPosicoes, useMeusItens, useRemoverPosicao } from "../api/meusItens";
import { Carregando, MensagemErro, Rotulo } from "../componentes/Basicos";
import { CampoBuscaItem, Miniatura, ResultadoBuscaItem } from "../componentes/BuscaItem";
import { analiseDosMeusItens } from "../componentes/mascote/analise";
import { MascotesFixos } from "../componentes/mascote/MascotesFixos";
import { IconeMochila } from "../componentes/meusItens/BotaoTenhoItem";
import { FormPosicao } from "../componentes/meusItens/FormPosicao";
import { textoPrevisaoAntiga } from "../componentes/PrevisaoAntiga";
import { emReais, formatarReais, useCambio } from "../lib/cambio";
import { formatarData, formatarDataNumerica, formatarInteiro, formatarPreco, formatarResultado, formatarVariacao } from "../lib/formato";
import { t, useIdioma } from "../lib/idioma";
import { type Direcao, type LeituraPosicao, lerPosicao, type MotivoSemDirecao } from "../lib/posicao";
import { BotaoPrimario, BotaoSecundario, CabecalhoSecao } from "./inicio/ui";

export function MeusItens() {
  useIdioma();
  const { data: usuario, isPending: carregandoUsuario } = useUsuario();
  const consulta = useMeusItens();
  const dados = consulta.data;
  const [adicionando, setAdicionando] = useState(false);
  const falas = analiseDosMeusItens({ logado: Boolean(usuario), dados });
  const vazio = dados?.posicoes.length === 0;

  return (
    // pb: o fim da página não fica escondido atrás dos mascotes de plantão no canto.
    <div className="mx-auto max-w-6xl space-y-14 pb-44">
      <section data-tv={t("Meus itens", "My items")}>
        <CabecalhoSecao
          nivel={1}
          titulo={t("Meus itens", "My items")}
          texto={t("O que você tem e quanto pagou. Para só acompanhar um preço, use a Minha lista.", "What you own and what you paid. To just follow a price, use My list.")}
        />
      </section>

      {carregandoUsuario ? (
        <Carregando />
      ) : !usuario ? (
        <Vazio
          titulo={t("Entre para registrar seus itens.", "Sign in to add your items.")}
          texto={t("As compras ficam na sua conta Steam, e só você vê.", "Purchases are saved to your Steam account, and only you see them.")}
          acao={<BotaoPrimario para="/entrar">{t("Entrar com a Steam", "Sign in with Steam")}</BotaoPrimario>}
        />
      ) : consulta.isPending ? (
        <Carregando texto={t("Carregando seus itens…", "Loading your items…")} />
      ) : !dados ? (
        <MensagemErro
          titulo={t("Não foi possível carregar seus itens.", "Couldn't load your items.")}
          detalhe={t("Recarregue a página em alguns segundos.", "Reload the page in a few seconds.")}
        />
      ) : (
        <>
          {!vazio && <Resumo totais={dados.totais} />}

          {(vazio || adicionando) && (
            <section data-tv={t("Adicionar compra", "Add a purchase")} className="space-y-6">
              <CabecalhoSecao
                titulo={vazio ? t("Adicione sua primeira compra", "Add your first purchase") : t("Adicionar compra", "Add a purchase")}
                extra={!vazio && <BotaoSecundario tamanho="sm" aoClicar={() => setAdicionando(false)}>{t("Fechar", "Close")}</BotaoSecundario>}
              />
              {/* Fica aberto depois da primeira compra: quem está registrando costuma ter mais de uma. */}
              <NovaCompra aoSalvar={() => setAdicionando(true)} />
            </section>
          )}

          {!vazio && (
            <section data-tv={t("Suas compras", "Your purchases")} className="space-y-6">
              <CabecalhoSecao
                titulo={t("Suas compras", "Your purchases")}
                extra={!adicionando && <BotaoSecundario tamanho="sm" aoClicar={() => setAdicionando(true)}>{t("Adicionar compra", "Add a purchase")}</BotaoSecundario>}
              />
              <div data-tour="meus-compras" className="grid gap-4 lg:grid-cols-2">
                {dados.posicoes.map((posicao) => <CardCompra key={posicao.id} posicao={posicao} />)}
              </div>
              <p className="max-w-3xl text-xs leading-relaxed text-apagado">
                {t(
                  "As contas são em dólar, a moeda dos preços do site. O que você pagou em real foi convertido pela cotação guardada na compra; o ≈ R$ usa a de hoje. A taxa da Steam é de uns 15%, com mínimo de 2 centavos por unidade, e por isso pesa mais em item barato. A leitura só descreve a previsão de 7 dias e não é recomendação.",
                  "All math is in dollars, the currency of the site's prices. What you paid in reais was converted at the rate saved with the purchase. The Steam fee is about 15%, with a 2-cent minimum per unit, so it weighs more on cheap items. The reading only describes the 7-day forecast and isn't advice.",
                )}
              </p>
            </section>
          )}
        </>
      )}

      <MascotesFixos falas={falas} />
    </div>
  );
}

const corDoResultado = (valor: number) => (Math.round(valor * 100) === 0 ? "text-texto" : valor > 0 ? "text-destaque" : "text-queda");

function Resumo({ totais }: { totais: TotaisPosicoes }) {
  const cotacao = useCambio().data;
  const tem = totais.contadas > 0;
  const fora = [
    totais.sem_venda > 0 && t(`${totais.sem_venda} sem venda nos últimos 30 dias`, `${totais.sem_venda} with no sale in the last 30 days`),
    totais.sem_preco > 0 && t(`${totais.sem_preco} ainda sem preço`, `${totais.sem_preco} with no price yet`),
  ].filter(Boolean);
  const quantasFora = totais.sem_venda + totais.sem_preco;

  return (
    <section data-tour="meus-resumo" aria-label={t("Resumo dos itens", "Items summary")} className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <BlocoValor rotulo={t("Total pago", "Total paid")} valor={tem ? formatarPreco(totais.pago) : "—"} />
        <BlocoValor rotulo={t("Valor agora", "Value now")} valor={tem ? formatarPreco(totais.valor_agora) : "—"} detalhe={tem ? emReais(totais.valor_agora, cotacao) : null} />
        <BlocoValor rotulo={t("Você receberia", "You'd receive")} valor={tem ? formatarPreco(totais.liquido) : "—"} detalhe={tem ? (emReais(totais.liquido, cotacao) ?? t("depois da taxa", "after the fee")) : null} />
        <BlocoValor
          rotulo={t("Resultado", "Result")}
          valor={tem ? formatarResultado(totais.resultado) : "—"}
          cor={tem ? corDoResultado(totais.resultado) : undefined}
          detalhe={tem && totais.pago > 0 ? t(`${formatarVariacao(totais.resultado / totais.pago)} depois da taxa`, `${formatarVariacao(totais.resultado / totais.pago)} after the fee`) : null}
        />
      </div>
      {(quantasFora > 0 || totais.vende_pouco > 0) && (
        <div role="note" className="bloco space-y-1.5 px-5 py-4 text-sm leading-relaxed text-suave">
          {quantasFora > 0 && (
            <p>
              <span className="text-texto">
                {t(
                  `${quantasFora} de ${totais.compras} ${totais.compras === 1 ? "compra" : "compras"} fora da soma`,
                  `${quantasFora} of ${totais.compras} ${totais.compras === 1 ? "purchase" : "purchases"} left out of the sum`,
                )}
              </span>
              {": "}
              {fora.join(t(" e ", " and "))}. {t(`Você pagou ${formatarPreco(totais.pago_fora)} nisso.`, `You paid ${formatarPreco(totais.pago_fora)} for that.`)}
            </p>
          )}
          {totais.vende_pouco > 0 && (
            <p>
              <span className="text-texto">
                {t(
                  `${totais.vende_pouco} na soma com preço incerto`,
                  `${totais.vende_pouco} in the sum with an uncertain price`,
                )}
              </span>
              {": "}
              {t("o item vende pouco, e pode não sair pelo preço mostrado.", "the item sells little and may not go for the price shown.")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function BlocoValor({ rotulo, valor, detalhe, cor = "text-texto" }: { rotulo: string; valor: string; detalhe?: string | null; cor?: string }) {
  return (
    <div className="bloco flex min-w-0 flex-col gap-3 p-4 sm:p-5">
      <Rotulo>{rotulo}</Rotulo>
      <div className="mt-auto space-y-1.5">
        <p className={`font-mono text-lg leading-none break-words sm:text-2xl ${cor}`}>{valor}</p>
        <p className="min-h-4 font-mono text-[11px] text-apagado">{detalhe}</p>
      </div>
    </div>
  );
}

/** A busca à esquerda, o item escolhido com o formulário à direita, como em Alertas. */
function NovaCompra({ aoSalvar }: { aoSalvar: () => void }) {
  const [busca, setBusca] = useState("");
  const [escolhido, setEscolhido] = useState<ItemResumo | null>(null);
  const [salva, setSalva] = useState(false);

  return (
    <div data-tour="meus-novo" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
      <div className="bloco min-w-0 space-y-4 px-3 pt-4 pb-3">
        <div className="px-2"><Rotulo destaque>{busca.trim() ? t("Resultado da busca", "Search results") : t("Mais negociados", "Most traded")}</Rotulo></div>
        <CampoBuscaItem busca={busca} aoBuscar={setBusca} />
        <ResultadoBuscaItem
          busca={busca}
          escolhido={escolhido}
          aoEscolher={(item) => {
            setEscolhido(item);
            setSalva(false);
          }}
        />
      </div>

      <div className="bloco min-w-0 p-5">
        {!escolhido ? (
          <div className="grid place-items-center gap-3 px-6 py-14 text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-bloco-alto text-apagado"><IconeMochila tamanho={20} /></span>
            <p className="max-w-56 text-sm text-suave">{t("Escolha o item que você tem.", "Pick the item you own.")}</p>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex min-w-0 items-center gap-3">
              <Miniatura item={escolhido} />
              <div className="min-w-0">
                <p className="truncate text-sm">{escolhido.nome}</p>
                <p className="font-mono text-[11px] text-apagado">{t("último preço", "last price")} {escolhido.preco_atual !== null ? formatarPreco(escolhido.preco_atual) : "—"}</p>
              </div>
            </div>
            {salva ? (
              <div className="space-y-3 py-4 text-center">
                <p role="status" className="text-sm">{t("Compra guardada.", "Purchase saved.")}</p>
                <button type="button" onClick={() => setSalva(false)} className="cursor-pointer text-sm text-destaque hover:underline">
                  {t("Adicionar outra deste item", "Add another of this item")}
                </button>
              </div>
            ) : (
              <FormPosicao
                key={escolhido.id}
                itemId={escolhido.id}
                aoSalvar={() => {
                  setSalva(true);
                  aoSalvar();
                }}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const DIRECAO: Record<Direcao, { titulo: () => string; cor: string }> = {
  queda: { titulo: () => t("Previsão de queda", "Forecast: down"), cor: "text-queda" },
  alta: { titulo: () => t("Previsão de alta", "Forecast: up"), cor: "text-destaque" },
  sem_direcao: { titulo: () => t("Sem direção clara", "No clear direction"), cor: "text-suave" },
};

const SEM_DIRECAO: Record<MotivoSemDirecao, (posicao: Posicao) => string> = {
  sem_preco: () => t("O item ainda não tem preço coletado.", "The item has no collected price yet."),
  sem_venda: ({ item }) =>
    item.data_ultima_venda
      ? t(`Ninguém compra este item desde ${formatarData(item.data_ultima_venda)}, então não há preço de hoje.`, `Nobody has bought this item since ${formatarData(item.data_ultima_venda)}, so there's no price for today.`)
      : t("Não há venda registrada deste item.", "There's no recorded sale of this item."),
  sem_previsao: () => t("Não há previsão de 7 dias com faixa para este item.", "There's no 7-day forecast with a range for this item."),
  desatualizada: ({ previsao }) => textoPrevisaoAntiga(previsao.data_base),
  piso: () => t("Está no menor preço do mercado, onde a previsão não diz muito.", "It's at the market's lowest price, where the forecast says little."),
  pouco_volume: () => t("Vende pouco: o preço e a previsão enganam.", "It sells little: price and forecast are misleading."),
  incerteza_alta: () => t("A previsão está incerta demais.", "The forecast is too uncertain."),
  perto_do_preco: () => t("A faixa prevista passa pelo preço de hoje ou fica perto demais dele.", "The forecast range crosses today's price or sits too close to it."),
};

const FAIXA_COBRE = {
  toda: () => t("A faixa prevista inteira cobre.", "The whole forecast range covers it."),
  parte: () => t("Da faixa prevista, só a parte de cima cobre.", "Only the upper part of the forecast range covers it."),
  nada: () => t("A faixa prevista não chega ao preço que empata.", "The forecast range doesn't reach the break-even price."),
};

/** O que a leitura quer dizer para esta compra: o motivo, se vender hoje cobre o pago e se a faixa cobre. */
function explicar(posicao: Posicao, { motivo, cobreHoje, faixaCobre }: LeituraPosicao): string {
  // De graça, qualquer venda cobre: a comparação não diria nada.
  const custou = posicao.valor_pago > 0;
  return [
    motivo && SEM_DIRECAO[motivo](posicao),
    custou && cobreHoje !== null &&
      (cobreHoje
        ? t("Pelo preço de hoje, a venda cobre o que você pagou.", "At today's price, a sale covers what you paid.")
        : t("Pelo preço de hoje, a venda não cobre o que você pagou.", "At today's price, a sale doesn't cover what you paid.")),
    custou && faixaCobre && FAIXA_COBRE[faixaCobre](),
  ].filter(Boolean).join(" ");
}

function CardCompra({ posicao }: { posicao: Posicao }) {
  const remover = useRemoverPosicao();
  const [modo, setModo] = useState<"ver" | "editar" | "apagar">("ver");
  // Ao fechar a edição ou desistir de apagar, o foco volta ao botão que abriu, em vez de sumir da página.
  const voltarPara = useRef<"editar" | "apagar" | null>(null);
  const focarAoVoltar = (qual: "editar" | "apagar") => (botao: HTMLButtonElement | null) => {
    if (botao && voltarPara.current === qual) {
      voltarPara.current = null;
      botao.focus();
    }
  };
  const fechar = () => {
    voltarPara.current = modo === "ver" ? null : modo;
    setModo("ver");
  };
  const { item, previsao } = posicao;
  const leitura = lerPosicao(posicao);
  const visual = DIRECAO[leitura.direcao];
  const comPreco = posicao.situacao_preco === "ok";
  const velha = leitura.motivo === "desatualizada";
  const faixa = previsao.disponivel && !velha && previsao.intervalo_inferior != null && previsao.intervalo_superior != null;
  const pagoUnidade = posicao.moeda === "BRL" ? `${formatarReais(posicao.valor_pago)} (${formatarPreco(posicao.valor_pago_usd)})` : formatarPreco(posicao.valor_pago);

  return (
    <article className="bloco flex min-w-0 flex-col gap-5 p-5">
      <div className="flex min-w-0 items-center gap-3">
        <Miniatura item={item} />
        <div className="min-w-0 flex-1">
          <h3><Link to={`/itens/${item.id}`} className="block truncate text-sm hover:text-destaque">{item.nome}</Link></h3>
          <p className="mt-0.5 font-mono text-[11px] leading-relaxed text-apagado">
            {posicao.valor_pago === 0
              ? t(`${formatarInteiro(posicao.quantidade)} × sem custo`, `${formatarInteiro(posicao.quantidade)} × free`)
              : `${formatarInteiro(posicao.quantidade)} × ${pagoUnidade}`}
            {posicao.data_compra && t(` em ${formatarDataNumerica(posicao.data_compra)}`, ` on ${formatarDataNumerica(posicao.data_compra)}`)}
          </p>
        </div>
      </div>

      {modo === "editar" ? (
        <FormPosicao itemId={item.id} posicao={posicao} aoSalvar={fechar} aoCancelar={fechar} />
      ) : (
        <>
          <div className="space-y-1">
            <p className={`text-xl leading-tight titulo ${visual.cor}`}>{visual.titulo()}</p>
            <p className="text-xs leading-relaxed text-suave">{explicar(posicao, leitura)}</p>
          </div>

          <dl className="grid grid-cols-2 gap-2">
            <Numero
              rotulo={comPreco || item.preco_atual === null ? t("Preço agora", "Price now") : t("Última venda", "Last sale")}
              valor={item.preco_atual === null ? "—" : formatarPreco(item.preco_atual)}
              detalhe={comPreco && item.data_preco ? t(`de ${formatarDataNumerica(item.data_preco)}`, `from ${formatarDataNumerica(item.data_preco)}`) : !comPreco && item.data_ultima_venda ? t(`em ${formatarDataNumerica(item.data_ultima_venda)}`, `on ${formatarDataNumerica(item.data_ultima_venda)}`) : null}
              apagado={!comPreco}
            />
            <Numero rotulo={t("Empata vendendo a", "Breaks even at")} valor={posicao.valor_pago === 0 ? t("qualquer preço", "any price") : formatarPreco(posicao.preco_equilibrio)} detalhe={posicao.valor_pago === 0 ? null : t("já com a taxa da Steam", "after the Steam fee")} />
            <Numero
              rotulo={t("Resultado", "Result")}
              valor={posicao.resultado === null ? "—" : formatarResultado(posicao.resultado)}
              cor={posicao.resultado === null ? undefined : corDoResultado(posicao.resultado)}
              detalhe={posicao.liquido === null ? null : t(`receberia ${formatarPreco(posicao.liquido)}`, `you'd receive ${formatarPreco(posicao.liquido)}`)}
              apagado={!comPreco}
            />
            <Numero
              rotulo={t("Previsão em 7 dias", "7-day forecast")}
              valor={faixa ? `${formatarPreco(previsao.intervalo_inferior!)} – ${formatarPreco(previsao.intervalo_superior!)}` : "—"}
              detalhe={faixa ? t("faixa de 80%, por unidade", "80% range, per unit") : null}
              apagado={!faixa}
              pequeno
            />
          </dl>

          <div className="mt-auto flex flex-wrap items-center gap-1.5">
            {modo === "apagar" ? (
              <>
                <span className="mr-1 text-xs text-suave">{t("Apagar esta compra?", "Delete this purchase?")}</span>
                <Acao onClick={() => remover.mutate(posicao.id)} disabled={remover.isPending} perigo>
                  {remover.isPending ? t("Apagando…", "Deleting…") : t("Apagar", "Delete")}
                </Acao>
                <Acao foco onClick={() => { fechar(); remover.reset(); }}>{t("Cancelar", "Cancel")}</Acao>
                {remover.isError && <p role="alert" className="w-full text-xs text-queda">{t("Não deu para apagar. Tente de novo.", "Couldn't delete. Try again.")}</p>}
              </>
            ) : (
              <>
                <Acao ref={focarAoVoltar("editar")} rotulo={t(`Editar compra de ${item.nome}`, `Edit purchase of ${item.nome}`)} onClick={() => setModo("editar")}>{t("Editar", "Edit")}</Acao>
                <Acao ref={focarAoVoltar("apagar")} rotulo={t(`Apagar compra de ${item.nome}`, `Delete purchase of ${item.nome}`)} onClick={() => setModo("apagar")} perigo>{t("Apagar", "Delete")}</Acao>
              </>
            )}
          </div>
        </>
      )}
    </article>
  );
}

function Numero({ rotulo, valor, detalhe, cor = "text-texto", apagado = false, pequeno = false }: {
  rotulo: string;
  valor: string;
  detalhe?: string | null;
  cor?: string;
  apagado?: boolean;
  /** Para a faixa, que são dois preços e não cabe no tamanho dos outros. */
  pequeno?: boolean;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 rounded-2xl bg-bloco-alto px-3.5 py-3">
      <dt className="text-xs text-suave">{rotulo}</dt>
      <dd className={`font-mono leading-snug ${pequeno ? "text-xs sm:text-sm" : "text-base"} ${apagado ? "text-apagado" : cor}`}>{valor}</dd>
      {detalhe && <dd className="font-mono text-[10px] text-apagado">{detalhe}</dd>}
    </div>
  );
}

function Acao({ ref, children, onClick, disabled, rotulo, perigo = false, foco = false }: {
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  /** Nome para leitor de tela, quando o texto sozinho não diz de qual compra se trata. */
  rotulo?: string;
  perigo?: boolean;
  foco?: boolean;
}) {
  return (
    <button
      ref={ref}
      type="button"
      autoFocus={foco}
      aria-label={rotulo}
      onClick={onClick}
      disabled={disabled}
      className={`cursor-pointer rounded-xl bg-bloco-alto px-3 py-1.5 text-xs transition-colors disabled:cursor-default disabled:opacity-40 ${
        perigo ? "text-apagado hover:text-queda" : "text-suave hover:text-destaque"
      }`}
    >
      {children}
    </button>
  );
}

function Vazio({ titulo, texto, acao }: { titulo: string; texto: string; acao: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-bloco border border-dashed border-bloco-borda bg-bloco px-6 py-14 text-center">
      <span className="mb-1 grid size-14 place-items-center rounded-2xl bg-bloco-alto text-apagado"><IconeMochila tamanho={26} /></span>
      <p className="text-lg text-texto">{titulo}</p>
      <p className="max-w-sm text-sm text-suave">{texto}</p>
      <div className="mt-3">{acao}</div>
    </div>
  );
}
