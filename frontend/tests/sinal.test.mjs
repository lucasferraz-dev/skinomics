import assert from "node:assert/strict";
import { test } from "node:test";
import { diasEntre, previsaoDesatualizada, sinalDoModelo } from "../src/lib/sinal.ts";

const previsao = (previsto, inferior, superior, extra = {}) => ({
  disponivel: true, preco_base: 1, preco_previsto: previsto, intervalo_inferior: inferior, intervalo_superior: superior, ...extra,
});

test("alta forte quando até o pior caso da faixa fica acima do preço-base", () => {
  const sinal = sinalDoModelo(previsao(1.1, 1.02, 1.2), 500);
  assert.equal(sinal.nivel, "alta_forte");
  assert.ok(sinal.ponteiro > 0.6);
});

test("baixa forte quando até o melhor caso fica abaixo", () => {
  assert.equal(sinalDoModelo(previsao(0.9, 0.8, 0.98), 500).nivel, "baixa_forte");
});

test("alta, baixa e neutro quando a faixa cruza o preço-base", () => {
  assert.equal(sinalDoModelo(previsao(1.05, 0.95, 1.15), 500).nivel, "alta");
  assert.equal(sinalDoModelo(previsao(0.95, 0.85, 1.05), 500).nivel, "baixa");
  assert.equal(sinalDoModelo(previsao(1.005, 0.92, 1.09), 500).nivel, "neutro");
});

test("sem leitura com dados frágeis", () => {
  assert.deepEqual(sinalDoModelo(undefined, 500), { tipo: "sem", motivo: "sem_previsao" });
  assert.deepEqual(sinalDoModelo(previsao(1.1, null, 1.2), 500), { tipo: "sem", motivo: "sem_previsao" });
  assert.deepEqual(sinalDoModelo(previsao(1.1, 1.02, 1.2), 30), { tipo: "sem", motivo: "pouco_volume" });
  assert.deepEqual(sinalDoModelo(previsao(1.1, 0.7, 1.5), 500), { tipo: "sem", motivo: "incerteza_alta" });
});

test("item no piso de preço da Steam fica sem leitura, mesmo com o pior caso acima", () => {
  const piso = { disponivel: true, preco_base: 0.03, preco_previsto: 0.032, intervalo_inferior: 0.0305, intervalo_superior: 0.035 };
  assert.deepEqual(sinalDoModelo(piso, 5000), { tipo: "sem", motivo: "piso" });
});

test("previsão marcada como desatualizada pela API fica sem leitura", () => {
  assert.deepEqual(sinalDoModelo(previsao(1.1, 1.02, 1.2, { desatualizada: true }), 500), { tipo: "sem", motivo: "desatualizada" });
});

test("previsão atrás do último preço do item fica sem leitura", () => {
  const antiga = previsao(1.1, 1.02, 1.2, { data_base: "2026-12-05" });
  assert.deepEqual(sinalDoModelo(antiga, 500, "2026-12-26"), { tipo: "sem", motivo: "desatualizada" });
  // Com o preço de ontem a previsão ainda vale: o dia de hoje pode estar incompleto na série.
  assert.equal(sinalDoModelo(previsao(1.1, 1.02, 1.2, { data_base: "2026-12-25" }), 500, "2026-12-26").tipo, "leitura");
  assert.equal(sinalDoModelo(antiga, 500).tipo, "leitura");
});

test("regra de previsão desatualizada", () => {
  const base = (data_base, extra = {}) => ({ disponivel: true, data_base, ...extra });
  assert.equal(diasEntre("2026-12-05", "2026-12-26"), 21);
  assert.equal(diasEntre("2026-12-31", "2027-01-01"), 1);
  assert.equal(previsaoDesatualizada(base("2026-12-26"), "2026-12-26"), false);
  assert.equal(previsaoDesatualizada(base("2026-12-25"), "2026-12-26"), false);
  assert.equal(previsaoDesatualizada(base("2026-12-24"), "2026-12-26"), true);
  assert.equal(previsaoDesatualizada(base("2026-12-26", { desatualizada: true }), "2026-12-26"), true);
  assert.equal(previsaoDesatualizada(base("2026-12-05")), false);
  assert.equal(previsaoDesatualizada(undefined, "2026-12-26"), false);
  assert.equal(previsaoDesatualizada({ disponivel: false, desatualizada: true }, "2026-12-26"), false);
});
