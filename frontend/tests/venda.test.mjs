import assert from "node:assert/strict";
import { test } from "node:test";
import { semVendaRecente } from "../src/lib/venda.ts";

test("item sem preço não conta como parado", () => {
  assert.equal(semVendaRecente({ data_preco: null, data_ultima_venda: null }), false);
});

test("venda dentro de 30 dias não é parado; mais que isso é", () => {
  assert.equal(semVendaRecente({ data_preco: "2026-12-26", data_ultima_venda: "2026-11-26" }), false);
  assert.equal(semVendaRecente({ data_preco: "2026-12-26", data_ultima_venda: "2026-11-25" }), true);
  assert.equal(semVendaRecente({ data_preco: "2026-12-26", data_ultima_venda: "2024-08-24" }), true);
});

test("série sem nenhuma venda de verdade é parado", () => {
  assert.equal(semVendaRecente({ data_preco: "2026-12-26", data_ultima_venda: null }), true);
});
