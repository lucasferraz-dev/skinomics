import { t } from "../lib/idioma";
import { corDaRaridade } from "../lib/raridade";
import { Link } from "react-router";

import { type ItemResumo, useHistorico, usePrevisao } from "../api/itens";
import { Medalha, type TipoMedalha } from "../paginas/inicio/Medalha";
import { diasAntes, formatarData, formatarInteiro, formatarPreco } from "../lib/formato";
import { semVendaRecente } from "../lib/venda";
import { jogoDoItem } from "../lib/jogos";
import { sinalDoModelo } from "../lib/sinal";
import { Variacao } from "./Basicos";
import { VitrineRaridade } from "./Vitrine";
import { ChaveirosDoItem } from "./chaveiro/Chaveiro";
import { IconeTema } from "./chaveiro/IconeTema";
import { categoriaDoItem, nomeDoTema } from "./chaveiro/temas";
import { SeloSinal } from "./SinalModelo";
import { Sparkline } from "./Sparkline";

/**
 * Card de item: um bloco da grade com a imagem sobre o fundo da raridade (brilho e retícula na
 * cor dela) e, embaixo, nome, preço, variação da semana e o gráfico de 30 dias. Os chaveiros mini pendem da borda de
 * cima da vitrine (os normais cairiam no card da linha de baixo).
 */
export function CardItem({ item, medalha }: { item: ItemResumo; medalha?: TipoMedalha }) {
  const inicio = item.data_preco ? diasAntes(item.data_preco, 30) : undefined;
  const { data: pontos } = useHistorico(item.id, inicio, item.data_preco !== null);
  const categoria = categoriaDoItem(item);
  const { data: previsao } = usePrevisao(item.id, 7);
  const cor = corDaRaridade(item);
  const tipo = (categoria ? nomeDoTema(categoria.nome) : undefined) ?? item.tipo ?? jogoDoItem(item.appid)?.nome;

  return (
    // Os chaveiros ficam fora do link: arrastar um deles não pode abrir o item ao soltar.
    <div className="group bloco relative flex min-w-0 p-2.5 transition-colors duration-300 hover:border-destaque/35">
      <Link to={`/itens/${item.id}`} className="flex w-full min-w-0 flex-col">
        <VitrineRaridade cor={cor} className="h-40">
          {item.icon_url ? (
            <img
              src={`${item.icon_url}/192fx192f`}
              alt=""
              loading="lazy"
              draggable={false}
              className="absolute inset-0 m-auto h-28 w-auto -rotate-6 object-contain drop-shadow-[0_14px_22px_rgba(0,0,0,0.7)] transition-transform duration-500 group-hover:-rotate-12 group-hover:scale-110"
            />
          ) : (
            <span className="absolute inset-0 grid place-items-center font-mono text-2xl text-apagado">
              {item.nome.slice(0, 2).toUpperCase()}
            </span>
          )}
          {medalha && <Medalha tipo={medalha} tamanho="pequena" className="absolute top-3 left-3 -rotate-[8deg]" />}
        </VitrineRaridade>

        <div className="flex flex-1 flex-col gap-2 px-2 pt-3 pb-1">
          <div className="min-w-0">
            <p className="truncate text-sm transition-colors group-hover:text-destaque" title={item.nome}>
              {item.nome}
            </p>
            {tipo && (
              <p className="flex items-center gap-1.5 truncate text-xs text-apagado">
                {categoria && <IconeTema tema={categoria} tamanho={12} />}
                {tipo}
              </p>
            )}
          </div>
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <p className="font-mono text-xl">{item.preco_atual !== null ? formatarPreco(item.preco_atual) : "—"}</p>
              <p className="font-mono text-xs">
                <Variacao valor={item.variacao_7d} sufixo="7d" />
              </p>
            </div>
            <Sparkline valores={pontos?.map((ponto) => ponto.preco) ?? []} largura={92} altura={34} />
          </div>
          <div className="mt-auto flex min-h-6 items-center justify-between gap-2">
            <p className="truncate font-mono text-[11px] text-apagado">
              {semVendaRecente(item)
                ? item.data_ultima_venda
                  ? t(`Sem venda desde ${formatarData(item.data_ultima_venda)}`, `No sale since ${formatarData(item.data_ultima_venda)}`)
                  : t("Nunca vendido no período", "No sales on record")
                : item.volume_7d !== null
                  ? t(`${formatarInteiro(item.volume_7d)} vendas em 7d`, `${formatarInteiro(item.volume_7d)} sales in 7d`)
                  : t("Sem vendas", "No sales")}
            </p>
            <SeloSinal sinal={sinalDoModelo(previsao, item.volume_7d, item.data_preco)} />
          </div>
        </div>
      </Link>
      <ChaveirosDoItem item={item} tamanho="mini" direita="1rem" className="top-0!" />
    </div>
  );
}

/** Lugar de um card enquanto a lista carrega. */
export function CardItemCarregando() {
  return (
    <div className="bloco animate-pulse space-y-3 p-2.5">
      <div className="h-40 rounded-vitrine bg-bloco-alto" />
      <div className="h-3 w-3/4 rounded bg-painel" />
      <div className="h-5 w-1/3 rounded bg-painel" />
    </div>
  );
}
