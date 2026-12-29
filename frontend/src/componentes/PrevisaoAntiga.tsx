import { formatarDataNumerica } from "../lib/formato";
import { t } from "../lib/idioma";

/**
 * O texto de previsão velha (regra em lib/sinal.ts, previsaoDesatualizada), o mesmo em todas as telas:
 * diz de quando é a previsão e que ela não serve para comparar com o preço de hoje.
 */
export function textoPrevisaoAntiga(dataBase?: string | null): string {
  return dataBase
    ? t(
        `Previsão de ${formatarDataNumerica(dataBase)}, anterior ao preço de hoje. A próxima sai depois da coleta de preços.`,
        `Forecast from ${formatarDataNumerica(dataBase)}, before today's price. The next one comes after the price update.`,
      )
    : t(
        "A previsão é anterior ao preço de hoje. A próxima sai depois da coleta de preços.",
        "The forecast predates today's price. The next one comes after the price update.",
      );
}
