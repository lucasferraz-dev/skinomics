import { type ItemResumo, useItens } from "../api/itens";
import { formatarPreco } from "../lib/formato";
import { t } from "../lib/idioma";
import { corDaRaridade } from "../lib/raridade";
import { ChaveirosDoItem } from "./chaveiro/Chaveiro";
import { VitrineRaridade } from "./Vitrine";

/** Miniatura do item com o fundo de raridade (brilho, retícula e o traço embaixo). */
export function Miniatura({ item, tamanho = "size-12" }: { item: Pick<ItemResumo, "icon_url" | "nome" | "appid" | "raridade">; tamanho?: string }) {
  return (
    <VitrineRaridade cor={corDaRaridade(item)} className={`shrink-0 rounded-2xl! ${tamanho}`}>
      {item.icon_url ? (
        <img src={`${item.icon_url}/96fx96f`} alt="" className="absolute inset-[12%] size-[76%] object-contain drop-shadow-[0_6px_10px_rgba(0,0,0,0.6)]" />
      ) : (
        <span className="absolute inset-0 grid place-items-center font-mono text-xs text-apagado">{item.nome.slice(0, 2).toUpperCase()}</span>
      )}
    </VitrineRaridade>
  );
}

/** Campo de busca pelo nome, usado onde a pessoa escolhe um item do catálogo (Alertas e Meus itens). */
export function CampoBuscaItem({ busca, aoBuscar }: { busca: string; aoBuscar: (busca: string) => void }) {
  return (
    <div className="flex items-center gap-2.5 rounded-2xl border border-bloco-borda bg-fundo/60 px-4 transition-colors focus-within:border-destaque/60 focus-within:ring-2 focus-within:ring-destaque/15">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="var(--color-apagado)" strokeWidth="1.9" strokeLinecap="round" aria-hidden>
        <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4" />
      </svg>
      <input
        type="search"
        value={busca}
        onChange={(evento) => aoBuscar(evento.target.value)}
        placeholder={t("Buscar item pelo nome…", "Search an item by name…")}
        aria-label={t("Buscar item", "Search item")}
        className="w-full bg-transparent py-3 text-sm outline-none placeholder:text-apagado"
      />
    </div>
  );
}

/** Os itens que batem com a busca; sem busca, os mais negociados, que são os que mais gente procura. */
export function ResultadoBuscaItem({ busca, escolhido, aoEscolher }: {
  busca: string;
  escolhido: ItemResumo | null;
  aoEscolher: (item: ItemResumo) => void;
}) {
  const { data, isFetching, isError } = useItens(
    busca.trim() ? { busca: busca.trim(), por_pagina: 8 } : { ordenar: "volume_7d", direcao: "desc", por_pagina: 8 },
  );

  return (
    <ul className={`grid gap-1 sm:grid-cols-2 transition-opacity ${isFetching ? "opacity-60" : ""}`}>
      {(data?.itens ?? []).map((item) => {
        const ativo = escolhido?.id === item.id;
        return (
          <li key={item.id} className="relative min-w-0">
            {/* Os chaveiros mini ficam fora do botão: arrastar um deles não escolhe o item. */}
            <ChaveirosDoItem item={item} tamanho="mini" direita="0.75rem" className="z-10" />
            <button
              type="button"
              aria-pressed={ativo}
              onClick={() => aoEscolher(item)}
              className={`flex w-full items-center gap-3 rounded-2xl py-2 pr-24 pl-2 text-left transition-colors ${
                ativo ? "bg-destaque-fundo text-destaque ring-1 ring-destaque/30" : "hover:bg-bloco-alto"
              }`}
            >
              <Miniatura item={item} tamanho="size-11" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{item.nome}</span>
                <span className="font-mono text-[11px] text-apagado">{item.preco_atual !== null ? formatarPreco(item.preco_atual) : "—"}</span>
              </span>
            </button>
          </li>
        );
      })}
      {data && data.itens.length === 0 && (
        <li className="py-6 text-center text-sm text-suave sm:col-span-2">{t("Nenhum item com esse nome.", "No item with that name.")}</li>
      )}
      {isError && !data && (
        <li role="alert" className="py-6 text-center text-sm text-suave sm:col-span-2">{t("A busca não respondeu. Tente de novo.", "The search didn't respond. Try again.")}</li>
      )}
    </ul>
  );
}
