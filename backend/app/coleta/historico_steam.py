"""Baixa da Steam o histórico completo de preços dos itens ativos e regrava a série diária.

Uso, dentro de backend/:
    uv run python -m app.coleta.historico_steam [--moeda BRL] [--intervalo 20] [--variacao 0]
        [--itens NOME ...] [--arquivo app/coleta/itens_tf2.txt] [--pendentes] [--appid 730]

Cada execução cuida de um jogo só (`--appid`, padrão TF2): para o CS2, passe `--appid 730` e a
lista app/coleta/itens_cs2.txt.

Com `--treino`, os itens novos entram no catálogo inativos: servem só para treinar o modelo (não
aparecem no site nem ganham previsão) e a coleta não busca a imagem deles. É o modo da lista
app/coleta/itens_cs2_treino.txt, atualizada de vez em quando, fora da coleta diária. Sem
`--treino`, a lista manda: um item de treino que passa para a lista do site volta a ficar ativo.

Com `--pendentes`, só os itens cuja série ainda não chega a ontem: rodar de novo no mesmo dia não
pede nada à Steam, e uma coleta interrompida (429) continua de onde parou na próxima vez. É o modo
da coleta diária agendada (scripts/coleta_diaria.ps1).

Código de saída: 0 coletou tudo (ou nada a coletar); 1 erro inesperado; 10 a Steam pediu uma pausa
(429), o resto fica para a próxima vez; 11 precisa de alguém: cookie vencido ou conta em outra
moeda; 12 o banco não respondeu, e o que foi baixado ficou no PC para a próxima vez. (O 2 fica com o
argparse, para opção inválida.)

O banco só é usado no começo e no fim: durante o download, cada item espera num arquivo no PC
(app/coleta/espera.py). Assim o Neon dorme enquanto a Steam é consultada.

Serve para tapar lacunas e corrigir a série: a de cada item é trocada inteira pela que a
Steam devolve. Precisa do cookie de login em `SKINOMICS_STEAM_LOGIN_SECURE` (ver config.py);
são uma requisição por item, espaçadas pelo intervalo, e a coleta para no primeiro 429.
"""

import argparse
import logging
import sys
import time
from collections import defaultdict
from collections.abc import Callable, Iterator, Sequence
from contextlib import AbstractContextManager, contextmanager
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from itertools import batched
from pathlib import Path

import httpx2 as httpx
from sqlalchemy import func, select, update
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.coleta.espera import (
    HistoricoBaixado,
    apagar,
    arquivos,
    baixados_no_dia,
    guardar,
    ler,
)
from app.coleta.espera import pasta_padrao as pasta_de_espera
from app.coleta.execucao import anotar_falha, registrar_execucao
from app.coleta.gravacao import (
    ItemCatalogo,
    PrecoDia,
    gravar_itens,
    ja_no_catalogo,
    substituir_series,
)
from app.coleta.horas import guardar_horas, pasta_padrao
from app.coleta.icones_cs2 import baixar_imagens, baixar_raridades
from app.coleta.steam import (
    CS2,
    FORMATO_DA_MOEDA,
    TF2,
    ColetaInterrompidaError,
    LimiteDaSteamError,
    MercadoSteam,
    PontoHistorico,
)
from app.core.config import get_settings
from app.db.session import SessionLocal, engine
from app.models import Item, PrecoDiario, TipoColeta

log = logging.getLogger(__name__)

# Mesma precisão de preco_diario.preco.
_CASAS = Decimal("0.0001")


# Itens confirmados por vez no banco: um lote que falha não desfaz os anteriores.
ITENS_POR_LOTE = 25
# O Neon às vezes derruba a conexão; vale tentar de novo antes de deixar para a próxima execução.
TENTATIVAS_NO_BANCO = 3
ESPERA_DO_BANCO = 60.0

AbrirSessao = Callable[[], AbstractContextManager[Session]]


@dataclass
class ResumoHistorico:
    # Baixados da Steam nesta execução; `itens_ok` e `precos` contam o que chegou ao banco.
    baixados: int = 0
    itens_ok: int = 0
    precos: int = 0
    falhas: dict[str, str] = field(default_factory=dict)
    interrupcao: ColetaInterrompidaError | None = None
    # O banco não respondeu: o que foi baixado ficou no PC para a próxima execução.
    banco_fora: bool = False


def coletar(
    abrir_sessao: AbrirSessao,
    mercado: MercadoSteam,
    pasta: Path,
    agora: datetime | None = None,
    somente: Sequence[str] = (),
    appid: int = TF2,
    treino: bool = False,
    pendentes: bool = False,
    pasta_horas: Path | None = None,
    imagens_cs2: Callable[[], dict[str, str]] | None = None,
    cores_cs2: Callable[[], dict[str, str]] | None = None,
    esperar: Callable[[float], None] = time.sleep,
) -> ResumoHistorico:
    """Regrava a série de cada item ativo, ou só dos itens em `somente` (market_hash_name).

    O banco abre duas vezes, por pouco tempo: no começo, para saber o que coletar, e no fim, para
    receber tudo. Durante o download (horas) ele fica livre para dormir; cada item baixado espera
    na `pasta` (app/coleta/espera.py). O que uma execução anterior deixou lá é enviado no começo.

    Um item de `somente` que não está no catálogo é criado quando a Steam tem vendas dele. Um item
    que falha sozinho é pulado. Se a Steam recusar a coleta toda (429, login, moeda), os itens já
    baixados são gravados e o resto fica para a próxima execução.

    Com o banco fora do ar, a coleta baixa a lista `somente` mesmo assim, menos o que já baixou
    hoje, e guarda no PC. Sem lista não há como saber os itens, e o erro do banco sobe.

    Com `pasta_horas`, os pontos por hora do último mês também vão para o arquivo do item
    (app/coleta/horas.py); uma falha ao gravar o arquivo não derruba a coleta.

    Com `imagens_cs2`, a imagem de item novo do CS2 sai primeiro dali (o catálogo do CSGO-API, de
    graça) e só a que faltar custa um pedido à Steam. Com `cores_cs2`, ganha também a cor da
    raridade, sem a qual o site mostra faca e luva em cinza.
    """
    agora = agora or datetime.now(UTC)
    resumo = ResumoHistorico()
    hoje = agora.astimezone(UTC).date()

    try:
        with abrir_sessao() as sessao:
            if arquivos(pasta, appid):
                log.info("enviando ao banco o que a coleta anterior deixou no PC")
                gravar_baixados(sessao, pasta, appid, resumo, pasta_horas, sobra=True)
            nomes = _o_que_coletar(sessao, somente, appid, treino, pendentes, hoje)
    except OperationalError as erro:
        if not somente:
            raise
        log.warning("banco fora do ar, baixando para o PC: %s", _motivo(erro))
        guardados = baixados_no_dia(pasta, appid, hoje)
        nomes = [nome for nome in dict.fromkeys(somente) if nome not in guardados]
    if not nomes:
        resumo.banco_fora = bool(arquivos(pasta, appid))
        return resumo

    log.info("%d itens a coletar", len(nomes))
    _baixar(mercado, nomes, appid, treino, pasta, agora, resumo)

    if not resumo.baixados:
        erro = resumo.interrupcao or ValueError(f"nenhum item coletado: {resumo.falhas}")
        _registrar_falha(abrir_sessao, erro)
        if resumo.itens_ok:
            # A sobra da coleta anterior entrou no banco: quem chamou precisa saber disso.
            return resumo
        raise erro

    for tentativa in range(1, TENTATIVAS_NO_BANCO + 1):
        try:
            with abrir_sessao() as sessao:
                itens = gravar_baixados(sessao, pasta, appid, resumo, pasta_horas, agora)
                if somente and not treino and not resumo.interrupcao:
                    _buscar_icones(mercado, itens, imagens_cs2, cores_cs2)
                    sessao.commit()
            break
        except OperationalError as erro:
            log.warning("banco: tentativa %d falhou: %s", tentativa, _motivo(erro))
            if tentativa < TENTATIVAS_NO_BANCO:
                esperar(ESPERA_DO_BANCO)
    resumo.banco_fora = bool(arquivos(pasta, appid))
    return resumo


def _o_que_coletar(
    sessao: Session,
    somente: Sequence[str],
    appid: int,
    treino: bool,
    pendentes: bool,
    hoje: date,
) -> list[str]:
    if somente and not treino and (ativados := ativar_itens(sessao, somente, appid)):
        log.info("%d itens de treino passaram a aparecer no site", ativados)
    if pendentes:
        return itens_pendentes(sessao, hoje - timedelta(days=1), somente, appid)
    if somente:
        return list(dict.fromkeys(somente))
    consulta = select(Item.market_hash_name).where(Item.appid == appid, Item.ativo)
    nomes = list(sessao.scalars(consulta.order_by(Item.id)))
    if not nomes:
        raise ValueError("nenhum item ativo no catálogo")
    return nomes


def _baixar(
    mercado: MercadoSteam,
    nomes: Sequence[str],
    appid: int,
    treino: bool,
    pasta: Path,
    agora: datetime,
    resumo: ResumoHistorico,
) -> None:
    """Baixa cada item para a pasta de espera, sem tocar no banco."""
    for posicao, nome in enumerate(nomes):
        try:
            pontos = mercado.historico(appid, nome)
        except ColetaInterrompidaError as erro:
            resumo.interrupcao = erro
            resumo.falhas.update((n, "não coletado") for n in nomes[posicao:])
            return
        except (httpx.HTTPError, ValueError) as erro:
            resumo.falhas[nome] = f"{type(erro).__name__}: {erro}"
            log.warning("%s: %s", nome, resumo.falhas[nome])
            continue

        serie = serie_diaria(0, pontos, agora)
        if not serie:
            resumo.falhas[nome] = "nenhuma venda antes de hoje"
            continue
        guardar(pasta, appid, HistoricoBaixado(nome, not treino, agora, pontos))
        resumo.baixados += 1
        log.info(
            "%d/%d %s: %d dias (%s a %s)",
            posicao + 1,
            len(nomes),
            nome,
            len(serie),
            serie[0].data,
            serie[-1].data,
        )


def gravar_baixados(
    sessao: Session,
    pasta: Path,
    appid: int,
    resumo: ResumoHistorico,
    pasta_horas: Path | None = None,
    iniciada_em: datetime | None = None,
    sobra: bool = False,
) -> list[Item]:
    """Envia ao banco tudo o que está na pasta de espera do jogo; devolve os itens gravados.

    Cada lote é confirmado antes de os arquivos dele serem apagados: se a conexão cair no meio, o
    que falta continua no PC. Com `sobra`, é o resto de uma coleta que não terminou, e a execução
    fica como parcial.
    """
    gravados: list[Item] = []
    with registrar_execucao(sessao, TipoColeta.PRECOS) as execucao:
        if iniciada_em:
            execucao.iniciada_em = iniciada_em
        for lote in batched(arquivos(pasta, appid), ITENS_POR_LOTE, strict=False):
            baixados = [(arquivo, h) for arquivo in lote if (h := ler(arquivo))]
            itens, criados = _itens_do_catalogo(sessao, [h for _, h in baixados], appid)
            precos = [
                preco
                for _, h in baixados
                for preco in serie_diaria(itens[h.market_hash_name].id, h.pontos, h.baixado_em)
            ]
            substituir_series(sessao, precos)
            execucao.itens_novos = (execucao.itens_novos or 0) + criados
            execucao.itens_ok = (execucao.itens_ok or 0) + len(baixados)
            sessao.commit()

            for arquivo, h in baixados:
                if pasta_horas is not None:
                    item_id = itens[h.market_hash_name].id
                    try:
                        guardar_horas(pasta_horas, appid, item_id, h.pontos, h.baixado_em)
                    except OSError as erro:
                        log.warning("%s: horas não gravadas (%s)", h.market_hash_name, erro)
                apagar([arquivo])
            resumo.itens_ok += len(baixados)
            resumo.precos += len(precos)
            gravados.extend(itens.values())

        for nome, motivo in resumo.falhas.items():
            anotar_falha(execucao, appid, nome, motivo)
        if sobra:
            execucao.erro = "sobra de uma coleta que não terminou, enviada na execução seguinte"
        elif resumo.interrupcao:
            execucao.erro = str(resumo.interrupcao)
    log.info("%d itens gravados no banco", len(gravados))
    return gravados


def _itens_do_catalogo(
    sessao: Session, baixados: Sequence[HistoricoBaixado], appid: int
) -> tuple[dict[str, Item], int]:
    """Os itens do lote pelo nome, criando os que faltam; devolve também quantos criou."""
    chaves = [(appid, h.market_hash_name) for h in baixados]
    existentes = ja_no_catalogo(sessao, chaves)
    # Sem nome de exibição melhor à mão, usa o do mercado; o catálogo pode trocá-lo depois.
    faltando = [
        ItemCatalogo(appid, h.market_hash_name, h.market_hash_name, ativo=h.ativo)
        for h in baixados
        if (appid, h.market_hash_name) not in existentes
    ]
    gravar_itens(sessao, faltando)
    consulta = select(Item).where(
        Item.appid == appid, Item.market_hash_name.in_([nome for _, nome in chaves])
    )
    return {item.market_hash_name: item for item in sessao.scalars(consulta)}, len(faltando)


def _registrar_falha(abrir_sessao: AbrirSessao, erro: Exception) -> None:
    """Deixa no log de execuções uma coleta que não baixou nada."""
    try:
        with abrir_sessao() as sessao, registrar_execucao(sessao, TipoColeta.PRECOS):
            raise erro
    except OperationalError as do_banco:
        log.warning("falha não registrada, banco fora do ar: %s", _motivo(do_banco))
    except type(erro):
        pass


def _motivo(erro: OperationalError) -> str:
    """Só a mensagem do Postgres: o texto inteiro do SQLAlchemy leva o comando e os parâmetros."""
    return str(erro.orig).strip().splitlines()[-1]


def itens_pendentes(
    sessao: Session, ultimo_dia: date, nomes: Sequence[str] = (), appid: int = TF2
) -> list[str]:
    """Itens ativos (ou os de `nomes`) cuja série não chega a `ultimo_dia`, na ordem do catálogo.

    Um nome de `nomes` que ainda não está no catálogo também é pendente: a coleta o cria.
    """
    ultima_data = (
        select(PrecoDiario.item_id, func.max(PrecoDiario.data).label("ate"))
        .group_by(PrecoDiario.item_id)
        .subquery()
    )
    consulta = (
        select(Item.market_hash_name, ultima_data.c.ate)
        .outerjoin(ultima_data, ultima_data.c.item_id == Item.id)
        .where(Item.appid == appid)
        .order_by(Item.id)
    )
    consulta = (
        consulta.where(Item.market_hash_name.in_(nomes)) if nomes else consulta.where(Item.ativo)
    )
    em_dia = {
        nome for nome, ate in sessao.execute(consulta) if ate is not None and ate >= ultimo_dia
    }
    if nomes:
        return [nome for nome in dict.fromkeys(nomes) if nome not in em_dia]
    return [nome for nome, _ in sessao.execute(consulta) if nome not in em_dia]


def ativar_itens(sessao: Session, nomes: Sequence[str], appid: int) -> int:
    """Põe no site os itens da lista que estavam só no treino; devolve quantos mudaram."""
    resultado = sessao.execute(
        update(Item)
        .where(Item.appid == appid, Item.market_hash_name.in_(nomes), Item.ativo.is_(False))
        .values(ativo=True)
    )
    sessao.commit()
    return resultado.rowcount


def _buscar_icones(
    mercado: MercadoSteam,
    itens: Sequence[Item],
    imagens_cs2: Callable[[], dict[str, str]] | None = None,
    cores_cs2: Callable[[], dict[str, str]] | None = None,
) -> None:
    """Completa a imagem e a cor de quem entrou no catálogo pelo histórico, que não as traz.

    Sem imagem o item ainda funciona; por isso uma falha aqui não derruba a coleta.
    """
    sem_imagem_cs2 = [i for i in itens if i.appid == CS2 and not i.icon_url]
    if imagens_cs2 and sem_imagem_cs2:
        try:
            imagens = imagens_cs2()
        except (httpx.HTTPError, ValueError) as erro:
            log.warning("CSGO-API fora do ar, imagens pela Steam: %s", erro)
            imagens = {}
        for item in sem_imagem_cs2:
            item.icon_url = imagens.get(item.market_hash_name)
    sem_cor = [i for i in itens if i.appid == CS2 and not i.raridade]
    if cores_cs2 and sem_cor:
        try:
            cores = cores_cs2()
        except (httpx.HTTPError, ValueError) as erro:
            log.warning("CSGO-API fora do ar, itens seguem sem cor: %s", erro)
            cores = {}
        for item in sem_cor:
            item.raridade = cores.get(item.market_hash_name)
    for item in itens:
        if item.icon_url:
            continue
        try:
            item.icon_url = mercado.icone(item.appid, item.market_hash_name)
        except ColetaInterrompidaError as erro:
            log.warning("ícones interrompidos: %s", erro)
            return
        except httpx.HTTPError as erro:
            log.warning("%s: sem ícone (%s)", item.market_hash_name, erro)


def serie_diaria(item_id: int, pontos: Sequence[PontoHistorico], agora: datetime) -> list[PrecoDia]:
    """Um preço por dia, do primeiro dia com venda até ontem, no formato de tf2_historico.csv.

    O preço do dia é a média dos pontos ponderada pelo volume, e o volume é a soma. Um dia
    sem venda repete o último preço com volume 0 (`preenchido`). Hoje fica de fora porque
    a Steam ainda está fechando o dia.
    """
    hoje = agora.astimezone(UTC).date()
    por_dia: dict[date, list[PontoHistorico]] = defaultdict(list)
    for ponto in pontos:
        if ponto.momento.date() < hoje:
            por_dia[ponto.momento.date()].append(ponto)
    if not por_dia:
        return []

    serie: list[PrecoDia] = []
    dia = min(por_dia)
    while dia < hoje:
        vendas = por_dia.get(dia)
        if vendas:
            preco = _media_ponderada(vendas)
        serie.append(
            PrecoDia(
                item_id=item_id,
                data=dia,
                preco=preco,
                volume=sum(p.volume for p in vendas) if vendas else 0,
                preenchido=not vendas,
                coletado_em=agora,
            )
        )
        dia += timedelta(days=1)
    return serie


def _media_ponderada(pontos: Sequence[PontoHistorico]) -> Decimal:
    total = sum(p.volume for p in pontos)
    if total:
        media = sum(p.preco * p.volume for p in pontos) / total
    else:
        media = sum(p.preco for p in pontos) / len(pontos)
    return media.quantize(_CASAS, ROUND_HALF_UP)


def ler_lista(caminho: Path) -> list[str]:
    """Os market_hash_name de um arquivo, um por linha; ignora linhas vazias e comentários (#).

    O # só abre comentário no começo da linha ou depois de um espaço, porque há nomes com #
    no mercado (Mann Co. Supply Munition Series #91).
    """
    nomes = []
    for linha in caminho.read_text(encoding="utf-8").splitlines():
        nome = linha.strip()
        if nome.startswith("#"):
            continue
        nome = nome.split(" # ", 1)[0].strip()
        if nome:
            nomes.append(nome)
    return nomes


def _imagens_do_csgo_api() -> dict[str, str]:
    # Cliente próprio: o cookie da Steam não vai para o GitHub.
    with httpx.Client(timeout=120, follow_redirects=True) as cliente:
        return baixar_imagens(cliente)


def _cores_do_csgo_api() -> dict[str, str]:
    with httpx.Client(timeout=120, follow_redirects=True) as cliente:
        return baixar_raridades(cliente)


@contextmanager
def _abrir_banco() -> Iterator[Session]:
    """Sessão que fecha a conexão de verdade ao sair, em vez de guardá-la aberta no pool."""
    try:
        with SessionLocal() as sessao:
            yield sessao
    finally:
        engine.dispose()


def main() -> None:
    parser = argparse.ArgumentParser(description="Regrava o histórico de preços pela Steam.")
    parser.add_argument(
        "--pasta-horas",
        type=Path,
        default=pasta_padrao(),
        help="pasta dos pontos por hora (padrão: %%LOCALAPPDATA%%/Skinomics/horas)",
    )
    parser.add_argument(
        "--pasta-espera",
        type=Path,
        default=pasta_de_espera(),
        help="pasta do que falta mandar ao banco (padrão: %%LOCALAPPDATA%%/Skinomics/espera)",
    )
    parser.add_argument("--sem-horas", action="store_true", help="não guarda os pontos por hora")
    parser.add_argument(
        "--intervalo", type=float, default=20.0, help="segundos entre requisições (padrão: 20)"
    )
    parser.add_argument(
        "--variacao",
        type=float,
        default=0.0,
        help="até quantos segundos a mais, sorteados a cada requisição (padrão: 0)",
    )
    parser.add_argument(
        "--pendentes",
        action="store_true",
        help="só os itens cuja série ainda não chega a ontem (coleta diária e retomada)",
    )
    parser.add_argument(
        "--moeda",
        choices=sorted(FORMATO_DA_MOEDA),
        default="BRL",
        help="moeda da carteira da conta do cookie (padrão: BRL, a moeda da base)",
    )
    parser.add_argument(
        "--appid",
        type=int,
        choices=(TF2, CS2),
        default=TF2,
        help=f"jogo dos itens: {TF2} (TF2, padrão) ou {CS2} (CS2)",
    )
    parser.add_argument(
        "--treino",
        action="store_true",
        help="itens novos entram inativos, só para treinar o modelo, e sem buscar a imagem",
    )
    parser.add_argument(
        "--itens",
        nargs="+",
        default=(),
        metavar="NOME",
        help="só estes itens, pelo nome exato no mercado (os novos entram no catálogo)",
    )
    parser.add_argument(
        "--arquivo",
        type=Path,
        help="só os itens deste arquivo, um nome por linha (ex.: app/coleta/itens_tf2.txt)",
    )
    args = parser.parse_args()
    somente = [*args.itens, *(ler_lista(args.arquivo) if args.arquivo else [])]
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s", datefmt="%H:%M:%S")

    cookie = get_settings().steam_login_secure
    if not cookie:
        parser.error("defina SKINOMICS_STEAM_LOGIN_SECURE no .env (cookie do steamcommunity.com)")

    # Cabeçalho pronto em vez de `cookies=`: o valor já vem codificado (%7C) do navegador.
    cabecalho = {"Cookie": f"steamLoginSecure={cookie}"}
    with httpx.Client(timeout=30, headers=cabecalho) as cliente:
        mercado = MercadoSteam(
            cliente, moeda=args.moeda, intervalo=args.intervalo, variacao=args.variacao
        )
        try:
            resumo = coletar(
                _abrir_banco,
                mercado,
                args.pasta_espera,
                somente=somente,
                appid=args.appid,
                treino=args.treino,
                pendentes=args.pendentes,
                pasta_horas=None if args.sem_horas else args.pasta_horas,
                imagens_cs2=_imagens_do_csgo_api if args.appid == CS2 else None,
                cores_cs2=_cores_do_csgo_api if args.appid == CS2 else None,
            )
        except ColetaInterrompidaError as erro:
            print(f"Coleta interrompida antes do primeiro item: {erro}")
            sys.exit(_codigo_de_saida(erro))

    # O coleta_diaria.ps1 lê estas duas primeiras frases.
    if not (resumo.baixados or resumo.itens_ok or resumo.falhas or resumo.banco_fora):
        print("Nada a coletar: todos os itens já estão em dia.")
        return
    print(f"{resumo.itens_ok} itens e {resumo.precos} preços diários gravados.")
    for nome, motivo in resumo.falhas.items():
        print(f"  falhou ({motivo}): {nome}")
    if resumo.interrupcao:
        print(f"Coleta interrompida: {resumo.interrupcao}")
    if resumo.banco_fora:
        print("Banco fora do ar: o que foi baixado ficou no PC e vai na próxima execução.")
    codigo = _codigo_de_saida(resumo.interrupcao) if resumo.interrupcao else 0
    # O cookie vencido (11) vem antes: é o único que precisa de alguém.
    if resumo.banco_fora and codigo != 11:
        codigo = 12
    sys.exit(codigo)


def _codigo_de_saida(erro: ColetaInterrompidaError) -> int:
    """10: é só esperar (429); 11: alguém precisa agir (cookie vencido, conta em outra moeda)."""
    return 10 if isinstance(erro, LimiteDaSteamError) else 11


if __name__ == "__main__":
    main()
