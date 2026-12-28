import type { HorizontePrevisao, usePrevisao } from "../api/itens";
import { formatarData, formatarInstante, formatarPreco } from "../lib/formato";
import { t } from "../lib/idioma";
import { previsaoDesatualizada } from "../lib/sinal";
import { Carregando, Rotulo, Variacao } from "./Basicos";
import { ConfiancaPrevisao } from "./ConfiancaPrevisao";
import { Abas } from "../paginas/inicio/ui";

export function PrevisaoPreco({ consulta, horizonte, dataPreco, aoMudarHorizonte }: {
  consulta: ReturnType<typeof usePrevisao>;
  horizonte: HorizontePrevisao;
  /** Dia do último preço do item, para saber se a previsão ficou para trás. */
  dataPreco?: string | null;
  aoMudarHorizonte: (valor: HorizontePrevisao) => void;
}) {
  const { data, isPending, isError, refetch } = consulta;
  const disponivel = !isPending && !isError && data?.disponivel && data.preco_previsto != null;
  // Previsão velha: o aviso vem primeiro e a estimativa antiga fica apagada, sem a variação, que
  // seria lida como "em relação a hoje".
  const velha = Boolean(disponivel) && previsaoDesatualizada(data, dataPreco);

  return (
    <section>
      <Rotulo destaque>{t("Previsão", "Forecast")}</Rotulo>
      <Abas
        className="mt-3 bg-fundo!"
        rotulo={t("Horizonte da previsão", "Forecast horizon")}
        valor={horizonte}
        aoMudar={aoMudarHorizonte}
        opcoes={([7, 15, 30] as const).map((opcao) => ({ valor: opcao, rotulo: t(`${opcao} dias`, `${opcao} days`) }))}
      />
      <div className="mt-3 space-y-3">
        {isPending ? <Carregando texto={t("Carregando previsão…", "Loading forecast…")} /> : isError ? (
          <div role="alert" className="mt-3 text-sm text-suave">
            <p>{t("Não foi possível carregar a previsão.", "Couldn't load the forecast.")}</p>
            <button type="button" className="mt-2 underline" onClick={() => void refetch()}>
              {t("Tentar novamente", "Try again")}
            </button>
          </div>
        ) : !data?.disponivel || data.preco_previsto == null ? (
          <p className="mt-3 text-sm text-suave">
            {data?.motivo === "sem_modelo_ativo"
              ? t("Sem previsão para este horizonte.", "No forecast for this horizon.")
              : data?.motivo === "sem_venda_recente"
                ? t(
                    "Sem previsão: o item não tem venda há mais de 30 dias, então não há preço de verdade para prever.",
                    "No forecast: this item hasn't sold in over 30 days, so there's no real price to forecast.",
                  )
                : t("Esperando a previsão de hoje.", "Waiting for today's forecast.")}
          </p>
        ) : velha ? (
          <>
            <p role="status" className="text-sm text-texto">
              {t("Esta previsão é anterior ao preço de hoje. A próxima sai depois da coleta de preços.", "This forecast predates today's price. The next one comes after the price update.")}
            </p>
            <p className="text-xs text-apagado">
              {t(`A última publicada, só como referência: ${formatarPreco(data.preco_previsto)}.`, `The last one published, for reference only: ${formatarPreco(data.preco_previsto)}.`)}
            </p>
          </>
        ) : (
          <>
            <p className="text-xs text-suave">{t("Preço médio estimado", "Estimated average price")}</p>
            <div className="flex flex-wrap items-baseline gap-3">
              <p className="font-mono text-2xl">{formatarPreco(data.preco_previsto)}</p>
              <Variacao valor={data.variacao_prevista} />
            </div>
          </>
        )}
        {!velha && <ConfiancaPrevisao previsao={data} carregando={isPending} erro={isError} />}
        {disponivel && data && (
          <>
            {data.data_base && data.data_alvo && (
              <dl className="grid grid-cols-2 gap-2">
                <div className="rounded-2xl bg-bloco-alto px-3 py-2.5">
                  <dt className="text-xs text-suave">{t("Data-base", "Base date")}</dt>
                  <dd className="mt-1 font-mono text-xs">{formatarData(data.data_base)}</dd>
                </div>
                <div className="rounded-2xl bg-bloco-alto px-3 py-2.5">
                  <dt className="text-xs text-suave">{t(`Data-alvo (+${data.horizonte} dias)`, `Target date (+${data.horizonte} days)`)}</dt>
                  <dd className="mt-1 font-mono text-xs">{formatarData(data.data_alvo)}</dd>
                </div>
              </dl>
            )}
            {data.janela_inicio && data.janela_fim && (
              <p className="text-sm text-suave">
                {t(
                  `Média prevista entre ${formatarData(data.janela_inicio)} e ${formatarData(data.janela_fim)}.`,
                  `Predicted average between ${formatarData(data.janela_inicio)} and ${formatarData(data.janela_fim)}.`,
                )}
              </p>
            )}
            {data.data_base && data.preco_base != null && (
              <p className="text-xs text-suave">{t(`Sobre ${formatarPreco(data.preco_base)}.`, `From ${formatarPreco(data.preco_base)}.`)}</p>
            )}
            {!velha && data.historico_curto && (
              <p className="text-sm text-suave">{t("Pouco histórico para confiar nesta estimativa.", "Too little history to trust this estimate.")}</p>
            )}
            {!velha && data.incerteza_elevada && (
              <p role="status" className="text-sm text-amber-300">{t("Faixa larga: incerteza alta.", "Wide range: high uncertainty.")}</p>
            )}
            <details className="text-xs text-apagado">
              <summary className="cursor-pointer">{t("Sobre esta previsão", "About this forecast")}</summary>
              <p className="mt-2 break-all">{t("Versão", "Version")}: {data.modelo_versao}</p>
              {data.gerada_em && <p>{t(`Gerada em ${formatarInstante(data.gerada_em)}.`, `Generated on ${formatarInstante(data.gerada_em)}.`)}</p>}
            </details>
          </>
        )}
      </div>
    </section>
  );
}
