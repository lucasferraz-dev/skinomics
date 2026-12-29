import assert from "node:assert/strict";
import { test } from "node:test";
import { decidir as decidirCom, normalAcumulada, quantilNormal } from "../src/lib/decisao.ts";
import { sinalDoModelo, TAXA_STEAM } from "../src/lib/sinal.ts";

const decidir = (preco, historico, previsao, volume) =>
  decidirCom(preco, historico, previsao, sinalDoModelo(previsao, volume), TAXA_STEAM);

const previsao = (previsto, inferior, superior) => ({
  disponivel: true, preco_base: 10, preco_previsto: previsto, intervalo_inferior: inferior, intervalo_superior: superior, nivel_confianca: 0.8,
});
// 90 dias entre 10 e 14,45: o preço 10 é o mais barato do período.
const historico = Array.from({ length: 90 }, (_, i) => 10 + i * 0.05);

test("normal acumulada nos pontos conhecidos", () => {
  assert.ok(Math.abs(normalAcumulada(0) - 0.5) < 1e-7);
  assert.ok(Math.abs(normalAcumulada(1.2816) - 0.9) < 1e-4);
  assert.ok(Math.abs(normalAcumulada(-1.96) - 0.025) < 1e-4);
});

test("quantil é a inversa da acumulada", () => {
  assert.ok(Math.abs(quantilNormal(0.9) - 1.2816) < 1e-3);
  assert.ok(Math.abs(quantilNormal(0.5)) < 1e-9);
});

test("cobertura abaixo do prometido deixa as chances menos extremas", () => {
  const p = previsao(10.5, 9.8, 11.2);
  const prometida = decidir(10, historico, p, 500).chanceSubir;
  const medida = decidir(10, historico, { ...p, cobertura_teste: 0.7 }, 500).chanceSubir;
  assert.ok(medida < prometida && medida > 0.5);
});

test("faixa simétrica no preço de hoje dá 50% de chance de subir", () => {
  const d = decidir(10, historico, previsao(10, 9, 100 / 9), 500);
  assert.ok(Math.abs(d.chanceSubir - 0.5) < 1e-6);
  assert.ok(d.chanceLucro < d.chanceSubir);
});

test("barato no histórico e previsão de alta: comprar", () => {
  const d = decidir(10, historico, previsao(10.5, 9.8, 11.2), 500);
  assert.equal(d.veredito, "comprar");
  assert.ok(d.maisBaratoQue > 0.95);
  assert.ok(d.distanciaMediana < 0);
});

test("caro no histórico e previsão parada ou de queda: esperar", () => {
  const d = decidir(14.4, historico, { ...previsao(14.3, 13.5, 15), preco_base: 14.4 }, 500);
  assert.equal(d.veredito, "esperar");
});

test("chance de lucro desconta a taxa da Steam", () => {
  // Centro 15% acima: a chance de lucro fica perto de metade, não perto de 90%.
  const d = decidir(10, historico, previsao(11.5, 10.6, 12.5), 500);
  assert.ok(d.chanceSubir > 0.95);
  assert.ok(d.chanceLucro > 0.4 && d.chanceLucro < 0.6);
});

test("sem leitura com pouco histórico, pouco volume, piso ou sem previsão", () => {
  assert.equal(decidir(10, historico.slice(0, 10), previsao(11, 10, 12), 500).motivo, "pouco_historico");
  assert.equal(decidir(10, historico, previsao(11, 10, 12), 5).motivo, "pouco_volume");
  assert.equal(decidir(10, historico, { disponivel: false }, 500).motivo, "sem_previsao");
  assert.equal(decidir(0.03, historico.map(() => 0.03), { ...previsao(0.03, 0.03, 0.04), preco_base: 0.03 }, 500).motivo, "piso");
});

test("sem previsão ainda devolve a comparação com o histórico", () => {
  const d = decidir(10, historico, undefined, 500);
  assert.equal(d.veredito, "sem_leitura");
  assert.ok(d.maisBaratoQue > 0.95);
});

test("previsão atrás do último preço não dá veredito", () => {
  const historico = Array.from({ length: 90 }, (_, i) => 10 + i * 0.05);
  const antiga = { ...previsao(12, 11, 13), data_base: "2026-12-05" };
  const decisao = decidirCom(10, historico, antiga, sinalDoModelo(antiga, 500, "2026-12-26"), TAXA_STEAM);
  assert.equal(decisao.veredito, "sem_leitura");
  assert.equal(decisao.motivo, "desatualizada");
  assert.equal(decisao.chanceSubir, undefined);
  // O histórico de 90 dias continua valendo: não depende da previsão.
  assert.ok(decisao.maisBaratoQue > 0.9);
});
