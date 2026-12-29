import { t } from "../lib/idioma";
import { BotaoIdioma } from "./BotaoIdioma";
import { MenuConta } from "./Conta";
import { IconeFaq } from "./IconesAnimados";
import { Logo } from "./Logo";
import { SinoAlertas } from "./alertas/SinoAlertas";
import { AcessoAnalise } from "./MenuAnalise";
import { BotaoModoTv, classeBotaoRedondo } from "./modoTv/ModoTv";
import { BotaoTelaCheia } from "./modoTv/TelaCheia";
import { BotaoComoUsar } from "./tutorial/Tutorial";

/**
 * O header do site, igual na landing e no Terminal: alto, translúcido e fixo no topo, com o logo na ponta
 * esquerda e os botões redondos na direita, juntos numa pílula. O modo TV passeia pelas seções da página aberta; fora da
 * landing, o FAQ leva para a seção da landing.
 */
export function Cabecalho({ landing = false }: { landing?: boolean }) {
  return (
    <header className="sticky top-0 z-50 h-20 bg-fundo/70 backdrop-blur-md">
      <div className="flex h-full items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6 lg:px-10">
        <Logo grande />
        {/* Os botões redondos numa pílula, como um bloco da grade. */}
        <div className="flex items-center gap-0.5 rounded-full border border-bloco-borda bg-bloco/85 p-1 sm:gap-1 sm:p-1.5">
          <BotaoComoUsar />
          {/* No celular a pílula não cabe inteira: o FAQ some, como o modo TV e a tela cheia, e segue na landing. */}
          <a
            href={landing ? "#faq" : "/#faq"}
            data-tour="faq"
            aria-label={t("Perguntas frequentes", "Frequently asked questions")}
            title={t("Perguntas frequentes", "Frequently asked questions")}
            className={`hidden sm:grid ${classeBotaoRedondo}`}
          >
            <IconeFaq />
          </a>
          <BotaoModoTv />
          <BotaoTelaCheia />
          <span data-tour="menu-analise">
            <AcessoAnalise redondo />
          </span>
          <BotaoIdioma />
          <SinoAlertas />
          <span data-tour="conta">
            <MenuConta redondo />
          </span>
        </div>
      </div>
    </header>
  );
}
