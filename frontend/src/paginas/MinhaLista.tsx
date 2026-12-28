import { type ReactNode, useRef } from "react";
import { Link } from "react-router";

import { useUsuario } from "../api/auth";
import { useHistorico } from "../api/itens";
import { type ItemAcompanhado, useAlternarAcompanhamento, useMinhaLista } from "../api/minhaLista";
import { Carregando, MensagemErro, Rotulo, Variacao } from "../componentes/Basicos";
import { ChaveirosDoItem } from "../componentes/chaveiro/Chaveiro";
import { nomeDaCategoria } from "../componentes/chaveiro/temas";
import { analiseDaMinhaLista } from "../componentes/mascote/analise";
import { MascotesFixos } from "../componentes/mascote/MascotesFixos";
import { t, useIdioma } from "../lib/idioma";
import { VitrineRaridade } from "../componentes/Vitrine";
import { corDaRaridade } from "../lib/raridade";
import { diasAntes, formatarDiaMes, formatarPreco, formatarVariacao } from "../lib/formato";
import { jogoDoItem } from "../lib/jogos";
import { Tendencia } from "./ExplorarItens";
import { BotaoPrimario, CabecalhoSecao } from "./inicio/ui";

export function MinhaLista() {
  useIdioma();
  const { data: usuario, isPending: carregandoUsuario } = useUsuario();
  const consulta = useMinhaLista();
  const itens = consulta.data;
  const falas = analiseDaMinhaLista({ logado: Boolean(usuario), itens });

  // Quem mais subiu e quem mais caiu desde que entrou na lista (só itens com as duas pontas do preço).
  const comVariacao = (itens ?? [])
    .filter((item): item is ItemAcompanhado & { variacao_desde_inclusao: number } => item.variacao_desde_inclusao !== null)
    .sort((a, b) => b.variacao_desde_inclusao - a.variacao_desde_inclusao);
  const melhor = comVariacao[0];
  const pior = comVariacao.length > 1 ? comVariacao.at(-1) : undefined;
  const subiram = comVariacao.filter((item) => item.variacao_desde_inclusao > 0).length;
  const media = comVariacao.length ? comVariacao.reduce((soma, item) => soma + item.variacao_desde_inclusao, 0) / comVariacao.length : null;

  return (
    // pb: o fim da página não fica escondido atrás dos mascotes de plantão no canto.
    <div className="mx-auto max-w-6xl space-y-14 pb-44">
      <section data-tv={t("Minha lista", "My list")}>
        <CabecalhoSecao nivel={1} titulo={t("Minha lista", "My list")} />
      </section>

      {carregandoUsuario ? (
        <Carregando />
      ) : !usuario ? (
        <Vazio
          titulo={t("Entre para montar sua lista.", "Sign in to build your list.")}
          texto={t("A lista fica na sua conta Steam.", "The list is saved to your Steam account.")}
          acao={
            <BotaoPrimario para="/entrar">{t("Entrar com a Steam", "Sign in with Steam")}</BotaoPrimario>
          }
        />
      ) : consulta.isPending ? (
        <Carregando texto={t("Carregando sua lista…", "Loading your list…")} />
      ) : consulta.isError ? (
        <MensagemErro titulo={t("Não foi possível carregar sua lista.", "Couldn't load your list.")} />
      ) : itens!.length === 0 ? (
        <Vazio
          titulo={t("Sua lista está vazia.", "Your list is empty.")}
          texto={t('Use "Acompanhar" na página de um item.', 'Use "Follow" on an item\'s page.')}
          acao={<BotaoPrimario para="/itens">{t("Explorar itens", "Explore items")}</BotaoPrimario>}
        />
      ) : (
        <>
          <section aria-label={t("Resumo da lista", "List summary")} className="grid grid-cols-2 gap-4 md:grid-cols-3">
            <BlocoNumero rotulo={t("Itens na lista", "Items on the list")} valor={String(itens!.length)} />
            <BlocoNumero rotulo={t("Subiram desde que entraram", "Rose since they joined")} valor={`${subiram}/${comVariacao.length}`} />
            <BlocoNumero
              className="col-span-2 md:col-span-1"
              rotulo={t("Média desde que entraram", "Average since they joined")}
              valor={media === null ? "—" : formatarVariacao(media)}
              cor={media === null ? undefined : media >= 0 ? "text-destaque" : "text-queda"}
            />
          </section>

          {melhor && (
            <section data-tv={t("Desde que entraram", "Since they joined")} className="space-y-6">
              <CabecalhoSecao titulo={pior ? t("Melhor e pior", "Best and worst") : t("Seu item", "Your item")} extra={t("desde que entraram", "since they joined")} />
              {/* md:pb: espaço para os chaveiros que pendem embaixo das vitrines. */}
              <div data-tour="lista-destaques" className="grid gap-4 md:grid-cols-2 md:pb-24">
                <Destaque item={melhor} rotulo={pior ? t("Mais subiu", "Rose the most") : t("Desde que entrou", "Since it joined")} />
                {pior && <Destaque item={pior} rotulo={t("Mais caiu", "Fell the most")} />}
              </div>
            </section>
          )}

          <section data-tv={t("Todos os itens", "All items")} className="space-y-6">
            <CabecalhoSecao
              titulo={t("Todos os itens", "All items")}
              extra={t(`${itens!.length} ${itens!.length === 1 ? "item" : "itens"}`, `${itens!.length} ${itens!.length === 1 ? "item" : "items"}`)}
            />
            <Tabela itens={itens!} />
          </section>
        </>
      )}

      <MascotesFixos falas={falas} />
    </div>
  );
}

/** O item na vitrine, com a variação desde que entrou na lista em número grande e os chaveiros embaixo. */
function Destaque({ item, rotulo }: { item: ItemAcompanhado & { variacao_desde_inclusao: number }; rotulo: string }) {
  const card = useRef<HTMLAnchorElement>(null);
  const subiu = item.variacao_desde_inclusao >= 0;

  return (
    // Os chaveiros ficam fora do link: arrastar um deles não pode abrir o item ao soltar.
    <div className="relative min-w-0">
      <Link
        ref={card}
        to={`/itens/${item.id}`}
        data-poleiro
        className="group bloco grid min-w-0 gap-2 p-2.5 transition-colors duration-300 hover:border-destaque/35 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
      >
        <VitrineRaridade cor={corDaRaridade(item)} className="aspect-[16/10] select-none sm:aspect-auto sm:min-h-56">
          {item.icon_url ? (
            <img
              src={`${item.icon_url}/256fx256f`}
              alt=""
              draggable={false}
              className="absolute top-1/2 left-1/2 w-[58%] -translate-x-1/2 -translate-y-1/2 -rotate-12 drop-shadow-[0_18px_30px_rgba(0,0,0,0.7)] transition-transform duration-500 group-hover:scale-105 group-hover:-rotate-6"
            />
          ) : (
            <span className="absolute inset-0 grid place-items-center font-mono text-4xl text-apagado">{item.nome.slice(0, 2).toUpperCase()}</span>
          )}
        </VitrineRaridade>

        <div className="flex min-w-0 flex-col gap-4 p-3 sm:p-4">
          <Rotulo destaque>{rotulo}</Rotulo>
          <p className="line-clamp-2 text-base leading-snug transition-colors group-hover:text-destaque">{item.nome}</p>
          <p className={`font-mono text-5xl leading-none ${subiu ? "text-destaque" : "text-queda"}`}>{formatarVariacao(item.variacao_desde_inclusao)}</p>
          <div className="mt-auto space-y-1 pt-1 font-mono text-xs text-suave">
            <p>
              {item.preco_inclusao !== null && formatarPreco(item.preco_inclusao)}
              <span className="px-2 text-apagado" aria-hidden>→</span>
              <span className="text-texto">{item.preco_atual !== null ? formatarPreco(item.preco_atual) : "—"}</span>
            </p>
            <p className="text-apagado">{t(`na lista desde ${formatarDiaMes(item.incluido_em)}`, `on the list since ${formatarDiaMes(item.incluido_em)}`)}</p>
          </div>
        </div>
      </Link>
      <ChaveirosDoItem item={item} parede={card} direita="1.5rem" className="hidden md:block" />
    </div>
  );
}

function Tabela({ itens }: { itens: ItemAcompanhado[] }) {
  // A barra de "desde que entrou" usa a mesma escala para a lista toda, para dar para comparar.
  const escala = Math.max(0.05, ...itens.map((item) => Math.abs(item.variacao_desde_inclusao ?? 0)));

  return (
    <div data-tour="lista-tabela" className="bloco overflow-x-auto p-2">
      <table className="w-full min-w-[860px] text-left">
        <thead className="whitespace-nowrap">
          <tr className="border-b border-bloco-borda">
            <th className="px-4 py-3"><Rotulo>{t("Item", "Item")}</Rotulo></th>
            <th className="px-4 py-3 text-right"><Rotulo>{t("Hoje", "Today")}</Rotulo></th>
            <th className="px-4 py-3"><Rotulo>{t("Desde que entrou", "Since it joined")}</Rotulo></th>
            <th className="px-4 py-3 text-right"><Rotulo>{t("Var. 7d", "7d change")}</Rotulo></th>
            <th className="px-4 py-3"><Rotulo>{t("Tendência 30d", "30d trend")}</Rotulo></th>
            <th className="w-24" />
          </tr>
        </thead>
        <tbody>
          {itens.map((item) => (
            <Linha key={item.id} item={item} escala={escala} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Linha({ item, escala }: { item: ItemAcompanhado; escala: number }) {
  const alternar = useAlternarAcompanhamento();
  const inicio = item.data_preco ? diasAntes(item.data_preco, 30) : undefined;
  const historico = useHistorico(item.id, inicio, item.data_preco !== null);

  return (
    // A linha inteira é clicável: o link do nome se estende sobre ela (after:absolute).
    <tr className="group relative border-b border-bloco-borda/70 transition-colors last:border-0 hover:bg-bloco-alto">
      <td className="relative px-4 py-3">
        <ChaveirosDoItem item={item} tamanho="mini" direita="0.75rem" className="hidden sm:block" />
        <div className="flex items-center gap-3 sm:pr-24">
          <Miniatura item={item} />
          <div className="min-w-0">
            <Link to={`/itens/${item.id}`} className="block truncate text-sm transition-colors group-hover:text-destaque after:absolute after:inset-0">
              {item.nome}
            </Link>
            <span className="text-xs text-apagado">{nomeDaCategoria(item) ?? item.tipo ?? jogoDoItem(item.appid)?.nome}</span>
          </div>
        </div>
      </td>
      <td className="px-4 py-3 text-right font-mono text-sm">
        {item.preco_atual !== null ? formatarPreco(item.preco_atual) : <span className="text-apagado">—</span>}
      </td>
      <td className="px-4 py-3">
        <BarraDesde valor={item.variacao_desde_inclusao} escala={escala} />
        <span className="mt-1 block font-mono text-[10px] text-apagado">
          {item.preco_inclusao !== null && t(`de ${formatarPreco(item.preco_inclusao)}, `, `from ${formatarPreco(item.preco_inclusao)}, `)}
          {formatarDiaMes(item.incluido_em)}
        </span>
      </td>
      <td className="px-4 py-3 text-right text-sm">
        <Variacao valor={item.variacao_7d} />
      </td>
      <td className="px-4 py-3">
        <Tendencia pontos={historico.data} />
      </td>
      <td className="pr-4 text-right">
        {/* relative z-10: fica acima do link que cobre a linha inteira. */}
        <button
          type="button"
          onClick={() => alternar.mutate({ itemId: item.id, acompanhar: false })}
          disabled={alternar.isPending}
          className="relative z-10 rounded-xl px-3 py-1.5 text-xs text-apagado transition-colors hover:bg-fundo hover:text-queda disabled:opacity-50"
        >
          {t("Remover", "Remove")}
        </button>
      </td>
    </tr>
  );
}

/** Barra que sai do zero, para a direita (verde) quando subiu e para a esquerda (coral) quando caiu. */
function BarraDesde({ valor, escala }: { valor: number | null; escala: number }) {
  if (valor === null) return <span className="font-mono text-sm text-apagado">—</span>;
  const metade = Math.min(1, Math.abs(valor) / escala) * 50;
  const subiu = valor >= 0;
  return (
    <div className="flex items-center gap-3">
      <div className="relative h-2 w-24 shrink-0 rounded-full bg-bloco-alto" aria-hidden>
        <span className="absolute inset-y-[-3px] left-1/2 w-px bg-bloco-borda" />
        <span
          className={`absolute inset-y-0 rounded-full ${subiu ? "left-1/2 bg-destaque" : "right-1/2 bg-queda"}`}
          style={{ width: `${metade}%` }}
        />
      </div>
      <span className="text-sm"><Variacao valor={valor} /></span>
    </div>
  );
}

function Vazio({ titulo, texto, acao }: { titulo: string; texto: string; acao: ReactNode }) {
  return (
    <div data-tour="lista-vazia" className="flex flex-col items-center gap-3 rounded-bloco border border-dashed border-bloco-borda bg-bloco px-6 py-14 text-center">
      <span className="mb-1 grid size-14 place-items-center rounded-2xl bg-bloco-alto">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--color-apagado)" strokeWidth="1.5" strokeLinejoin="round" aria-hidden>
        <path d="M6 3h12v18l-6-4-6 4z" />
      </svg>
      </span>
      <p className="text-lg text-texto">{titulo}</p>
      <p className="max-w-sm text-sm text-suave">{texto}</p>
      <div className="mt-3">{acao}</div>
    </div>
  );
}

/** Um número do resumo da lista, no seu próprio bloco. */
function BlocoNumero({ rotulo, valor, cor = "text-texto", className = "" }: { rotulo: string; valor: string; cor?: string; className?: string }) {
  return (
    <div className={`bloco flex min-w-0 flex-col justify-between gap-3 p-5 ${className}`}>
      <Rotulo>{rotulo}</Rotulo>
      <p className={`font-mono text-3xl leading-none ${cor}`}>{valor}</p>
    </div>
  );
}

/** Miniatura do item com o fundo de raridade (brilho, retícula e o traço embaixo). */
function Miniatura({ item }: { item: Pick<ItemAcompanhado, "icon_url" | "nome" | "appid" | "raridade"> }) {
  return (
    <VitrineRaridade cor={corDaRaridade(item)} className="size-12 shrink-0 rounded-2xl!">
      {item.icon_url ? (
        <img src={`${item.icon_url}/96fx96f`} alt="" className="absolute inset-0 m-auto size-10 object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.6)]" />
      ) : (
        <span className="absolute inset-0 grid place-items-center font-mono text-xs text-apagado">{item.nome.slice(0, 2).toUpperCase()}</span>
      )}
    </VitrineRaridade>
  );
}
