import assert from "node:assert/strict";
import { test } from "node:test";
import { cortarEmMassa, filtrar, movimentosDoItem, porcentoSemSinal, vezesOTipico } from "../src/lib/movimentos.ts";

const lista = [
  { item_id: 1, appid: 440, tipo: "preco", data: "2026-12-27" },
  { item_id: 1, appid: 440, tipo: "vendas", data: "2026-12-27" },
  { item_id: 2, appid: 730, tipo: "preco", data: "2026-12-26" },
];

test("filtra por jogo e tipo, e sem filtro devolve tudo", () => {
  assert.equal(filtrar(lista, {}).length, 3);
  assert.deepEqual(filtrar(lista, { jogo: 440, tipo: "vendas" }), [lista[1]]);
  assert.deepEqual(filtrar(lista, { jogo: 730, tipo: "vendas" }), []);
});

test("dia de mercado todo: só os primeiros de cada jogo e tipo, e o resto da lista intacto", () => {
  const varios = (appid, tipo, em_massa, n) => Array.from({ length: n }, (_, i) => ({ item_id: i, appid, tipo, em_massa }));
  const corte = cortarEmMassa([...varios(730, "preco", true, 29), ...varios(730, "vendas", false, 12), ...varios(440, "preco", true, 11)]);
  assert.equal(corte.filter((m) => m.appid === 730 && m.tipo === "preco").length, 10);
  assert.equal(corte.filter((m) => m.tipo === "vendas").length, 12);
  assert.equal(corte.filter((m) => m.appid === 440).length, 10);
  assert.deepEqual(corte.slice(0, 10).map((m) => m.item_id), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("aviso do item só vale no mesmo dia do preço mostrado", () => {
  assert.equal(movimentosDoItem(lista, 1, "2026-12-27").length, 2);
  assert.equal(movimentosDoItem(lista, 2, "2026-12-27").length, 0);
  assert.equal(movimentosDoItem(lista, 1, null).length, 0);
  assert.deepEqual(movimentosDoItem(undefined, 1, "2026-12-27"), []);
});

test("porcentagem sem sinal nunca vira 0%", () => {
  assert.equal(porcentoSemSinal(-0.384), "38%");
  assert.equal(porcentoSemSinal(0), "1%");
});

test("vezes o dia típico", () => {
  assert.equal(vezesOTipico({ antes: 100, depois: 314 }), 3.1);
  assert.equal(vezesOTipico({ antes: 100, depois: 8490 }), 85);
});
