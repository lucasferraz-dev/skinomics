from collections.abc import Iterable, Sequence
from dataclasses import asdict, dataclass
from datetime import date, datetime
from decimal import Decimal

import psycopg
from sqlalchemy import func, select, text, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.models import Item, PrecoDiario

# Linhas por comando: mantém cada INSERT bem abaixo do limite de parâmetros do Postgres.
TAMANHO_DO_LOTE = 5_000


@dataclass(frozen=True)
class ItemCatalogo:
    appid: int
    market_hash_name: str
    nome: str
    tipo: str | None = None
    icon_url: str | None = None
    # Só vale na criação: um item que já existe não muda de ativo para inativo, nem o contrário.
    ativo: bool = True


@dataclass(frozen=True)
class PrecoDia:
    item_id: int
    data: date
    preco: Decimal
    volume: int
    preenchido: bool
    coletado_em: datetime


def ja_no_catalogo(sessao: Session, chaves: Iterable[tuple[int, str]]) -> set[tuple[int, str]]:
    """Quais destes (appid, market_hash_name) já existem: o resto entraria como item novo."""
    chaves = set(chaves)
    if not chaves:
        return set()
    consulta = select(Item.appid, Item.market_hash_name).where(
        tuple_(Item.appid, Item.market_hash_name).in_(chaves)
    )
    return {(appid, nome) for appid, nome in sessao.execute(consulta)}


def gravar_itens(sessao: Session, itens: Iterable[ItemCatalogo]) -> dict[tuple[int, str], int]:
    """Cria os itens novos e atualiza os existentes; devolve o id de cada (appid, nome)."""
    valores = [asdict(item) for item in itens]
    if not valores:
        return {}

    comando = insert(Item).values(valores)
    comando = comando.on_conflict_do_update(
        index_elements=[Item.appid, Item.market_hash_name],
        set_={
            "nome": comando.excluded.nome,
            # Um dado vazio na fonte não apaga o que já se sabia do item.
            "tipo": func.coalesce(comando.excluded.tipo, Item.tipo),
            "icon_url": func.coalesce(comando.excluded.icon_url, Item.icon_url),
            "atualizado_em": func.now(),
        },
    ).returning(Item.appid, Item.market_hash_name, Item.id)

    return {(appid, nome): id_ for appid, nome, id_ in sessao.execute(comando)}


def gravar_precos(sessao: Session, precos: Sequence[PrecoDia]) -> None:
    """Grava a série diária; um dia que já existe é sobrescrito pelo dado mais novo."""
    comando = insert(PrecoDiario)
    comando = comando.on_conflict_do_update(
        index_elements=[PrecoDiario.item_id, PrecoDiario.data],
        set_={
            "preco": comando.excluded.preco,
            "volume": comando.excluded.volume,
            "preenchido": comando.excluded.preenchido,
            "coletado_em": comando.excluded.coletado_em,
        },
    )
    for inicio in range(0, len(precos), TAMANHO_DO_LOTE):
        lote = precos[inicio : inicio + TAMANHO_DO_LOTE]
        sessao.execute(comando, [asdict(preco) for preco in lote])


def substituir_series(sessao: Session, precos: Sequence[PrecoDia]) -> None:
    """Troca a série inteira de cada item de `precos`, mexendo só no que mudou.

    Um dia que a fonte nova não tem não sobra da antiga. Um dia que continua igual não é regravado:
    a Steam devolve a série toda, mas de um dia para o outro só o último costuma mudar, e regravar
    um milhão de linhas por dia gasta tempo e espaço do banco à toa.
    """
    if not precos:
        return
    # A tabela temporária é da conexão; o truncate cobre uma transação que grave mais de um lote.
    sessao.execute(
        text(
            "CREATE TEMP TABLE IF NOT EXISTS serie_nova (LIKE preco_diario INCLUDING DEFAULTS)"
            " ON COMMIT DROP"
        )
    )
    sessao.execute(text("TRUNCATE serie_nova"))
    copiar = "COPY serie_nova (item_id, data, preco, volume, preenchido, coletado_em) FROM STDIN"
    conexao = sessao.connection()
    try:
        with (
            conexao.connection.driver_connection.cursor() as cursor,
            cursor.copy(copiar) as copia,
        ):
            for p in precos:
                copia.write_row((p.item_id, p.data, p.preco, p.volume, p.preenchido, p.coletado_em))
    except psycopg.OperationalError as erro:
        # O COPY vai direto ao driver, então o SQLAlchemy não vê que a conexão caiu: aqui ela é
        # descartada e o erro sai com o mesmo tipo dos outros comandos.
        conexao.invalidate(erro)
        raise OperationalError(copiar, None, erro) from erro
    sessao.execute(text("ANALYZE serie_nova"))
    sessao.execute(
        text("""
            DELETE FROM preco_diario p
            WHERE p.item_id IN (SELECT DISTINCT item_id FROM serie_nova)
              AND NOT EXISTS (
                  SELECT 1 FROM serie_nova n WHERE n.item_id = p.item_id AND n.data = p.data
              )
        """)
    )
    # Um dia gravado antes de terminar fica com a data de coleta nova, mesmo com o preço igual: as
    # consultas só contam o dia coletado depois que ele acabou.
    sessao.execute(
        text("""
            INSERT INTO preco_diario AS p (item_id, data, preco, volume, preenchido, coletado_em)
            SELECT item_id, data, preco, volume, preenchido, coletado_em FROM serie_nova
            ON CONFLICT (item_id, data) DO UPDATE SET
                preco = excluded.preco, volume = excluded.volume,
                preenchido = excluded.preenchido, coletado_em = excluded.coletado_em
            WHERE (p.preco, p.volume, p.preenchido)
                  IS DISTINCT FROM (excluded.preco, excluded.volume, excluded.preenchido)
               OR (p.coletado_em AT TIME ZONE 'UTC')::date <= p.data
        """)
    )
