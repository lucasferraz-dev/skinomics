from datetime import UTC, date, datetime, timedelta
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.posicao import Moeda
from app.schemas.item import ItemResumo

# Tetos só para barrar erro de digitação: bem acima do item mais caro do mercado.
QUANTIDADE_MAXIMA = 10_000
VALOR_MAXIMO = 1_000_000
# Reais por dólar: fora disto é número trocado, não câmbio.
COTACAO_MINIMA = 1
COTACAO_MAXIMA = 20
# O maior INTEGER do Postgres; acima disto a consulta quebraria.
ID_MAXIMO = 2_147_483_647
# O Mercado da Steam abriu neste dia.
PRIMEIRO_DIA = date(2012, 12, 12)


class DadosPosicao(BaseModel):
    model_config = ConfigDict(extra="forbid")

    quantidade: int = Field(ge=1, le=QUANTIDADE_MAXIMA)
    valor_pago: float = Field(
        ge=0,
        le=VALOR_MAXIMO,
        allow_inf_nan=False,
        description="Por unidade, na moeda informada; 0 para item que não custou nada",
    )
    moeda: Moeda
    cotacao: float | None = Field(
        None,
        ge=COTACAO_MINIMA,
        le=COTACAO_MAXIMA,
        description="Reais por dólar usados na conversão; obrigatória em BRL, vazia em USD",
    )
    data_compra: date | None = None

    @field_validator("data_compra")
    @classmethod
    def _data_possivel(cls, valor: date | None) -> date | None:
        # Um dia de folga: onde o fuso está à frente do UTC, "hoje" já é o dia seguinte.
        if valor is not None and not (
            PRIMEIRO_DIA <= valor <= datetime.now(UTC).date() + timedelta(days=1)
        ):
            raise ValueError("data da compra no futuro ou antes do Mercado da Steam existir")
        return valor

    @model_validator(mode="after")
    def _cotacao_combina_com_a_moeda(self) -> Self:
        if (self.moeda is Moeda.BRL) != (self.cotacao is not None):
            raise ValueError("cotacao é obrigatória em BRL e não existe em USD")
        return self


class NovaPosicao(DadosPosicao):
    item_id: int = Field(ge=1, le=ID_MAXIMO)


class PrevisaoPosicao(BaseModel):
    """O que a tela precisa da previsão de 7 dias; a completa fica em /itens/{id}/previsao."""

    disponivel: bool
    data_base: date | None = None
    data_alvo: date | None = None
    preco_base: float | None = None
    preco_previsto: float | None = None
    intervalo_inferior: float | None = Field(None, description="Faixa de 80% deste item, em USD")
    intervalo_superior: float | None = None
    incerteza_elevada: bool = False
    desatualizada: bool = False


SituacaoPreco = Literal["ok", "sem_venda", "sem_preco"]


class PosicaoResumo(BaseModel):
    id: int
    item: ItemResumo
    quantidade: int
    valor_pago: float = Field(description="Por unidade, na moeda digitada")
    moeda: Moeda
    cotacao: float | None
    valor_pago_usd: float = Field(description="Por unidade, em USD: a base das contas")
    data_compra: date | None
    criado_em: datetime
    preco_equilibrio: float = Field(
        description="Preço de venda, por unidade, que devolve o que foi pago depois da taxa"
    )
    situacao_preco: SituacaoPreco = Field(
        description="sem_venda: nenhuma venda nos últimos 30 dias, então não há preço de hoje"
    )
    # Totais da compra em USD; o que depende do preço de hoje fica nulo quando ele não existe.
    pago: float
    valor_agora: float | None
    liquido: float | None = Field(description="Soma do que sobra em cada venda, sem as taxas")
    resultado: float | None = Field(description="Líquido menos pago")
    previsao: PrevisaoPosicao


class TotaisPosicoes(BaseModel):
    """Somas em USD, só das compras cujo item tem preço de hoje: assim pago e valor comparam."""

    compras: int
    contadas: int
    sem_venda: int = Field(description="Fora da soma: item sem venda nos últimos 30 dias")
    sem_preco: int = Field(description="Fora da soma: item ainda sem preço coletado")
    pago_fora: float = Field(description="Quanto custaram as compras que ficaram fora da soma")
    vende_pouco: int = Field(description="Na soma, mas o item vende pouco e o preço é incerto")
    pago: float
    valor_agora: float
    liquido: float
    resultado: float


class MeusItens(BaseModel):
    posicoes: list[PosicaoResumo]
    totais: TotaisPosicoes
    moeda: Literal["USD"] = "USD"
