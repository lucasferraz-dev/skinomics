import type { Movimento } from "../api/movimentos";
import { formatarInteiro } from "../lib/formato";
import { localeAtual, t } from "../lib/idioma";
import { porcentoSemSinal, vezesOTipico } from "../lib/movimentos";

const emDias = (m: Movimento) => (m.dias === 1 ? t("1 dia", "1 day") : t(`${m.dias} dias`, `${m.dias} days`));

/** O que aconteceu, numa frase curta: "Subiu 38% em 1 dia". O mesmo texto na lista e na página do item. */
export function oQueMudou(m: Movimento): string {
  if (m.tipo === "vendas") {
    const vezes = vezesOTipico(m).toLocaleString(localeAtual());
    return t(`Vendeu ${vezes} vezes o de um dia típico`, `Sold ${vezes} times a typical day`);
  }
  const quanto = porcentoSemSinal(m.variacao);
  const dias = emDias(m);
  return m.variacao > 0 ? t(`Subiu ${quanto} em ${dias}`, `Up ${quanto} in ${dias}`) : t(`Caiu ${quanto} em ${dias}`, `Down ${quanto} in ${dias}`);
}

/** Até onde o item costuma ir, para comparar com o que mudou. */
export function oNormal(m: Movimento): string {
  if (m.tipo === "vendas") {
    const normal = formatarInteiro(Math.round(m.normal_ate));
    return t(`O normal deste item é até ${normal} vendas por dia`, `Normal for this item is up to ${normal} sales a day`);
  }
  const normal = porcentoSemSinal(m.normal_ate);
  return t(`O normal deste item é até ${normal} em ${emDias(m)}`, `Normal for this item is up to ${normal} in ${emDias(m)}`);
}
