import { type FormEvent, type ReactNode, useId, useState } from "react";

import { ErroApi } from "../../api/cliente";
import { type DadosPosicao, type Posicao, useCriarPosicao, useEditarPosicao } from "../../api/meusItens";
import { formatarDigitado, useCambioDoDia } from "../../lib/cambio";
import { formatarInteiro, formatarPreco } from "../../lib/formato";
import { idiomaAtual, t } from "../../lib/idioma";
import { lerCotacao, lerNumero, lerQuantidade } from "../../lib/posicao";
import { precoDeEquilibrio } from "../../lib/taxaSteam";
import { LuzBotao } from "../Basicos";

type Moeda = DadosPosicao["moeda"];

const paraCampo = (valor: number, casas = 2) => {
  const texto = valor.toFixed(Math.max(casas, (String(valor).split(".")[1] ?? "").length));
  return idiomaAtual() === "pt" ? texto.replace(".", ",") : texto;
};

/** Hoje no fuso de quem está vendo: o limite do campo de data. */
function hoje() {
  const agora = new Date();
  return new Date(Date.UTC(agora.getFullYear(), agora.getMonth(), agora.getDate())).toISOString().slice(0, 10);
}

const caixa =
  "flex items-center gap-2 rounded-2xl border border-bloco-borda bg-fundo/60 px-3.5 transition-colors focus-within:border-destaque/60 focus-within:ring-2 focus-within:ring-destaque/15";
const entrada = "w-full min-w-0 bg-transparent py-2.5 font-mono text-sm outline-none";

function Campo({ id, rotulo, children }: { id: string; rotulo: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="block text-xs text-suave">{rotulo}</label>
      <div className={caixa}>{children}</div>
    </div>
  );
}

/**
 * Registra ou edita uma compra. O preço pode ser em real ou dólar; em real, a cotação usada fica à vista
 * e pode ser trocada, porque é ela que vira a base em dólar das contas.
 */
export function FormPosicao({ itemId, posicao, aoSalvar, aoCancelar }: {
  itemId: number;
  /** Compra já registrada, para editar. */
  posicao?: Posicao;
  aoSalvar: () => void;
  aoCancelar?: () => void;
}) {
  const id = useId();
  const criar = useCriarPosicao();
  const editar = useEditarPosicao();
  const envio = posicao ? editar : criar;

  const [quantidade, setQuantidade] = useState(String(posicao?.quantidade ?? 1));
  const [preco, setPreco] = useState(posicao ? paraCampo(posicao.valor_pago) : "");
  const [moeda, setMoeda] = useState<Moeda>(posicao?.moeda ?? (idiomaAtual() === "pt" ? "BRL" : "USD"));
  const [data, setData] = useState(posicao?.data_compra ?? "");
  // `null` = segue a cotação do dia da compra; texto = a pessoa escolheu outra (ou a que já estava salva).
  const [cotacaoDigitada, setCotacaoDigitada] = useState<string | null>(posicao?.cotacao ? paraCampo(posicao.cotacao) : null);

  const emReal = moeda === "BRL";
  const dataValida = data === "" || (data >= "2012-12-12" && data <= hoje());
  const cambio = useCambioDoDia(data !== "" && dataValida ? data : null, emReal && cotacaoDigitada === null);
  const textoCotacao = cotacaoDigitada ?? (cambio.data ? paraCampo(cambio.data) : "");
  const cotacao = lerCotacao(textoCotacao);

  const unidades = lerQuantidade(quantidade);
  const valor = lerNumero(preco, idiomaAtual());
  const valorServe = valor !== null && valor <= 1_000_000;
  const emDolar = !valorServe ? null : emReal ? (cotacao === null ? null : valor / cotacao) : valor;
  const pronto = unidades !== null && emDolar !== null && dataValida && !envio.isPending;

  function mudar<T>(aplicar: (valor: T) => void) {
    return (novo: T) => {
      aplicar(novo);
      envio.reset();
    };
  }

  function enviar(evento: FormEvent) {
    evento.preventDefault();
    if (!pronto) return;
    const dados: DadosPosicao = {
      quantidade: unidades,
      valor_pago: valor!,
      moeda,
      cotacao: emReal ? cotacao : null,
      data_compra: data || null,
    };
    if (posicao) editar.mutate({ id: posicao.id, dados }, { onSuccess: aoSalvar });
    else criar.mutate({ ...dados, item_id: itemId }, { onSuccess: aoSalvar });
  }

  const aviso =
    unidades === null
      ? t("A quantidade vai de 1 a 10.000.", "Quantity goes from 1 to 10,000.")
      : preco.trim() === ""
        ? t("Digite quanto pagou em cada um. Se ganhou, ponha 0.", "Enter what you paid for each. If it was free, enter 0.")
        : !dataValida
          ? t("Escolha uma data até hoje.", "Pick a date up to today.")
          : valorServe && emDolar === null
            ? cambio.isFetching && cotacaoDigitada === null
              ? t("Buscando a cotação do dólar…", "Fetching the exchange rate…")
              : t("Sem cotação para converter. Digite quanto valia o dólar.", "No rate to convert with. Enter what the dollar was worth.")
            : null;

  // O valor como foi entendido, colado no campo: um ponto no lugar errado mudaria a conta em mil vezes.
  const entendido =
    preco.trim() === ""
      ? null
      : valor === null
        ? t("Não entendi esse valor. Escreva como 1500 ou 1.500,00.", "Couldn't read that amount. Write it like 1500 or 1,500.00.")
        : !valorServe
          ? t("O teto é 1.000.000 por unidade.", "The limit is 1,000,000 per unit.")
          : unidades !== null && unidades > 1
            ? `${formatarInteiro(unidades)} × ${formatarDigitado(valor, moeda)} = ${formatarDigitado(valor * unidades, moeda)}`
            : formatarDigitado(valor, moeda);

  return (
    <form onSubmit={enviar} className="w-full space-y-4">
      <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-3">
        <Campo id={`${id}-qtd`} rotulo={t("Quantidade", "Quantity")}>
          <input id={`${id}-qtd`} autoFocus={posicao !== undefined} inputMode="numeric" autoComplete="off" value={quantidade} onChange={(e) => mudar(setQuantidade)(e.target.value)} className={entrada} />
        </Campo>
        <Campo id={`${id}-preco`} rotulo={t("Preço pago em cada um", "Price paid for each")}>
          <div className="flex shrink-0 gap-0.5 rounded-xl bg-bloco-alto p-0.5" role="group" aria-label={t("Moeda", "Currency")}>
            {(["BRL", "USD"] as const).map((opcao) => (
              <button
                key={opcao}
                type="button"
                aria-pressed={moeda === opcao}
                onClick={() => mudar(setMoeda)(opcao)}
                className={`cursor-pointer rounded-lg px-2 py-1 font-mono text-[11px] transition-colors ${moeda === opcao ? "bg-destaque-fundo text-destaque" : "text-apagado hover:text-texto"}`}
              >
                {opcao === "BRL" ? "R$" : "US$"}
              </button>
            ))}
          </div>
          <input id={`${id}-preco`} inputMode="decimal" autoComplete="off" placeholder={paraCampo(0)} aria-invalid={preco.trim() !== "" && !valorServe} aria-describedby={`${id}-entendido`} value={preco} onChange={(e) => mudar(setPreco)(e.target.value)} className={`${entrada} placeholder:text-apagado`} />
        </Campo>
        <p id={`${id}-entendido`} aria-live="polite" className={`col-span-2 -mt-1 min-h-4 text-right font-mono text-[11px] ${preco.trim() !== "" && !valorServe ? "text-queda" : "text-suave"}`}>
          {entendido}
        </p>
      </div>

      <div className={`grid gap-3 ${emReal ? "grid-cols-[minmax(0,1fr)_7rem]" : ""}`}>
        <Campo id={`${id}-data`} rotulo={t("Data da compra (opcional)", "Purchase date (optional)")}>
          <input
            id={`${id}-data`}
            type="date"
            min="2012-12-12"
            max={hoje()}
            value={data}
            onChange={(e) => {
              mudar(setData)(e.target.value);
              // Outra data, outra cotação: a digitada valia para a data de antes.
              setCotacaoDigitada(null);
            }}
            className={`${entrada} [color-scheme:dark]`}
          />
        </Campo>
        {emReal && (
          <Campo id={`${id}-cotacao`} rotulo={t("Dólar em R$", "Dollar in R$")}>
            <input id={`${id}-cotacao`} inputMode="decimal" autoComplete="off" value={textoCotacao} onChange={(e) => mudar(setCotacaoDigitada)(e.target.value)} className={entrada} />
          </Campo>
        )}
      </div>

      <p className="text-xs leading-relaxed text-suave" aria-live="polite">
        {aviso ?? (emDolar !== null && (
          <>
            {emReal && (
              <>
                {cotacaoDigitada !== null
                  ? t("Pela cotação informada", "At the rate entered")
                  : data
                    ? t("Pela cotação do dia da compra", "At the purchase day's rate")
                    : t("Pela cotação de hoje", "At today's rate")}
                {": "}
                <span className="font-mono text-texto">{formatarPreco(emDolar)}</span>
                {t(" cada. ", " each. ")}
              </>
            )}
            {t("Empata, já com a taxa, a ", "Breaks even, after the fee, at ")}
            <span className="font-mono text-texto">{formatarPreco(precoDeEquilibrio(emDolar))}</span>.
          </>
        ))}
      </p>

      {envio.isError && (
        <p role="alert" className="text-xs text-queda">
          {envio.error instanceof ErroApi && envio.error.status === 409
            ? t("Sua conta chegou ao limite de compras. Apague uma para registrar outra.", "Your account reached the purchase limit. Delete one to add another.")
            : t("Não deu para salvar. Tente de novo.", "Couldn't save. Try again.")}
        </p>
      )}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={!pronto}
          className="group/botao relative flex-1 cursor-pointer overflow-hidden rounded-2xl bg-destaque px-4 py-3 text-sm font-semibold text-fundo active:translate-y-px disabled:cursor-default disabled:opacity-40"
        >
          <LuzBotao forte />
          {envio.isPending ? t("Salvando…", "Saving…") : posicao ? t("Salvar", "Save") : t("Adicionar", "Add")}
        </button>
        {aoCancelar && (
          <button type="button" onClick={aoCancelar} className="cursor-pointer rounded-2xl bg-bloco-alto px-4 py-3 text-sm text-suave transition-colors hover:text-texto">
            {t("Cancelar", "Cancel")}
          </button>
        )}
      </div>
    </form>
  );
}
