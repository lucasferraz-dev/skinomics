import { t } from "../lib/idioma";
import type { PrevisaoItem } from "../api/itens";
import { intervaloValido } from "../lib/grafico";

const percentual = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });

export function ConfiancaPrevisao({ previsao, carregando = false, erro = false }: {
  previsao?: PrevisaoItem;
  carregando?: boolean;
  erro?: boolean;
}) {
  const confianca = !carregando && !erro && intervaloValido(previsao)
    && previsao?.nivel_confianca != null ? percentual.format(previsao.nivel_confianca) : null;

  return (
    <section
      aria-label={t("Confiança da previsão", "Forecast confidence")}
      aria-busy={carregando}
      className="flex flex-wrap items-baseline justify-between gap-2 border-t border-borda pt-3"
    >
      <span className="text-sm text-suave">{t("Confiança nominal", "Nominal confidence")}</span>
      <span className={`font-mono ${confianca ? "text-lg text-destaque" : "text-xs text-suave"}`}>
        {carregando ? t("Carregando…", "Loading…") : confianca ?? t("Indisponível", "Unavailable")}
      </span>
    </section>
  );
}
