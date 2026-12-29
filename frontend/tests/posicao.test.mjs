import assert from "node:assert/strict";
import { test } from "node:test";
import { lerCotacao, lerNumero, lerPosicao, lerQuantidade } from "../src/lib/posicao.ts";
import { precoDeEquilibrio } from "../src/lib/taxaSteam.ts";

// Preço de hoje 10, volume alto e previsão do mesmo dia; cada teste muda só o que interessa.
const posicao = ({ faixa = [9, 11], equilibrio = 8, resultado = 1, item = {}, previsao = {}, situacao = "ok" } = {}) => ({
  situacao_preco: situacao,
  preco_equilibrio: equilibrio,
  resultado,
  item: { preco_atual: 10, data_preco: "2026-12-27", volume_7d: 500, ...item },
  previsao: {
    disponivel: true, data_base: "2026-12-27", preco_base: 10, preco_previsto: (faixa[0] + faixa[1]) / 2,
    intervalo_inferior: faixa[0], intervalo_superior: faixa[1], incerteza_elevada: false, desatualizada: false, ...previsao,
  },
});
const ler = (mudancas) => lerPosicao(posicao(mudancas));

test("direção: a faixa inteira de um lado do preço", () => {
  assert.equal(ler({ faixa: [8, 9.5] }).direcao, "queda");
  assert.equal(ler({ faixa: [10.5, 12] }).direcao, "alta");
  assert.deepEqual(ler(), { direcao: "sem_direcao", motivo: "perto_do_preco", cobreHoje: true, faixaCobre: "toda" });
});

test("compra no prejuízo também mostra a direção", () => {
  const prejuizo = { equilibrio: 20, resultado: -5 };
  assert.deepEqual(ler({ faixa: [8, 9.5], ...prejuizo }), { direcao: "queda", cobreHoje: false, faixaCobre: "nada" });
  assert.deepEqual(ler({ faixa: [10.5, 12], ...prejuizo }), { direcao: "alta", cobreHoje: false, faixaCobre: "nada" });
});

test("quanto da faixa alcança o preço que empata", () => {
  assert.equal(ler({ faixa: [10.5, 12], equilibrio: 10.5 }).faixaCobre, "toda");
  assert.equal(ler({ faixa: [10.5, 12], equilibrio: 12 }).faixaCobre, "parte");
  assert.equal(ler({ faixa: [10.5, 12], equilibrio: 12.01 }).faixaCobre, "nada");
  assert.equal(ler({ resultado: 0 }).cobreHoje, true);
});

test("movimento mínimo: mais de 1% e mais de um centavo", () => {
  assert.equal(ler({ faixa: [8, 9.9] }).direcao, "sem_direcao");
  assert.equal(ler({ faixa: [8, 9.89] }).direcao, "queda");
  assert.equal(ler({ faixa: [10.1, 12] }).direcao, "sem_direcao");
  assert.equal(ler({ faixa: [10.11, 12] }).direcao, "alta");
  // Num item de 10 centavos, 1 centavo já é 10%, mas é só o menor passo do preço.
  const barato = { item: { preco_atual: 0.1 }, previsao: { preco_base: 0.1 } };
  assert.equal(ler({ faixa: [0.11, 0.13], ...barato }).direcao, "sem_direcao");
  assert.equal(ler({ faixa: [0.12, 0.14], ...barato }).direcao, "alta");
});

test("faixa precisa ficar do mesmo lado do preço-base e do preço de hoje", () => {
  // O preço caiu depois da previsão: a faixa está acima de hoje só porque é de ontem.
  assert.equal(ler({ item: { preco_atual: 8, data_preco: "2026-12-28" } }).direcao, "sem_direcao");
  assert.equal(ler({ item: { preco_atual: 12, data_preco: "2026-12-28" } }).direcao, "sem_direcao");
});

test("sem preço de hoje não há leitura, mesmo com previsão", () => {
  const nada = { direcao: "sem_direcao", cobreHoje: null, faixaCobre: null };
  assert.deepEqual(ler({ faixa: [8, 9.5], situacao: "sem_venda", resultado: null }), { ...nada, motivo: "sem_venda" });
  assert.deepEqual(ler({ situacao: "sem_preco", resultado: null, item: { preco_atual: null } }), { ...nada, motivo: "sem_preco" });
});

test("previsão que falta, velha, larga ou de item ilíquido não tem direção nem fala da faixa", () => {
  const casos = [
    [{ previsao: { disponivel: false } }, "sem_previsao"],
    [{ previsao: { intervalo_superior: null } }, "sem_previsao"],
    [{ previsao: { desatualizada: true } }, "desatualizada"],
    [{ previsao: { data_base: "2026-12-25" } }, "desatualizada"],
    [{ previsao: { incerteza_elevada: true } }, "incerteza_alta"],
    [{ faixa: [4, 9.5] }, "incerteza_alta"],
    [{ item: { volume_7d: 69 } }, "pouco_volume"],
    [{ item: { volume_7d: null } }, "pouco_volume"],
  ];
  for (const [mudanca, motivo] of casos) {
    assert.deepEqual(ler({ faixa: [8, 9.5], ...mudanca }), { direcao: "sem_direcao", motivo, cobreHoje: true, faixaCobre: null });
  }
});

const confere = (idioma, casos) => {
  for (const [texto, valor] of Object.entries(casos)) assert.equal(lerNumero(texto, idioma), valor, `${idioma}: ${texto}`);
};

test("valor em português: ponto de milhar, vírgula decimal", () => {
  confere("pt", {
    "1.500": 1500, "12.000": 12000, "1.234.567,89": 1234567.89, "R$ 1.234,56": 1234.56, "1500": 1500,
    "0.255": 0.255, "0,255": 0.255, "1.50": 1.5, "1,50": 1.5, "12.5": 12.5, ",5": 0.5, "1,500": 1.5, "0": 0,
  });
});

test("valor em inglês: vírgula de milhar, ponto decimal", () => {
  confere("en", {
    "1,500": 1500, "12,000": 12000, "1,234,567.89": 1234567.89, "US$ 1,234.56": 1234.56, "$1500": 1500,
    "0.255": 0.255, "0,255": 0.255, "1.50": 1.5, "1,50": 1.5, "1.500": 1.5, ".5": 0.5,
  });
});

test("valor ambíguo ou malformado é recusado", () => {
  for (const texto of ["", "abc", ",", ".", "-3", "1-2", "1 500", "1e3", "12a", "1,2,3", "1.2.3", "1..5"]) {
    confere("pt", { [texto]: null });
    confere("en", { [texto]: null });
  }
  confere("pt", { "1234.567": null, "1.5000": null, "1.50,5": null, "1.23.456": null, "0.123.456": null, "1,234.56": null, "1.500,": null });
  confere("en", { "1234,567": null, "1,5000": null, "1,50.5": null, "1,23,456": null, "1.234,56": null });
});

test("cotação: vírgula e ponto são decimais, de 1 a 20", () => {
  assert.equal(lerCotacao("5,678"), 5.678);
  assert.equal(lerCotacao("5.678"), 5.678);
  assert.equal(lerCotacao("6"), 6);
  for (const texto of ["", "0,9", "20,1", "567", "5,6,7", "abc"]) assert.equal(lerCotacao(texto), null, texto);
});

test("preço que empata conta o mínimo de 1 centavo de cada taxa, como no back-end", () => {
  // Os mesmos casos de backend/tests/test_meus_itens.py.
  const casos = [[0, 0], [0.01, 0.03], [0.04, 0.06], [0.041, 0.07], [0.07, 0.09], [0.2, 0.23], [1, 1.15], [100, 115], [100000, 115000]];
  for (const [pago, preco] of casos) assert.equal(precoDeEquilibrio(pago), preco, String(pago));
});

test("quantidade é inteiro de 1 a 10.000", () => {
  assert.equal(lerQuantidade(" 3 "), 3);
  assert.equal(lerQuantidade("10000"), 10000);
  for (const texto of ["", "0", "10001", "1,5", "-1", "1e3"]) assert.equal(lerQuantidade(texto), null, texto);
});
