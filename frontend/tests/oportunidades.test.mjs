import assert from "node:assert/strict";
import { test } from "node:test";
import { escreverCenario, lerCenario, podeDestacar } from "../src/lib/oportunidades.ts";

const ler = (busca) => lerCenario(new URLSearchParams(busca));

test("sem nada na URL, TF2 em 7 dias na primeira página", () => {
  assert.deepEqual(ler(""), { jogo: "tf2", horizonte: 7, pagina: 1 });
});

test("link antigo, sem jogo, continua abrindo o TF2 em 30 dias", () => {
  assert.deepEqual(ler("horizonte=30&pagina=2"), { jogo: "tf2", horizonte: 30, pagina: 2 });
});

test("CS2 não tem 30 dias: cai para 15", () => {
  assert.deepEqual(ler("jogo=cs2&horizonte=30"), { jogo: "cs2", horizonte: 15, pagina: 1 });
  assert.deepEqual(ler("jogo=CS2&horizonte=7"), { jogo: "cs2", horizonte: 7, pagina: 1 });
});

test("valores inválidos viram o padrão", () => {
  assert.deepEqual(ler("jogo=rust&horizonte=20&pagina=-1"), { jogo: "tf2", horizonte: 7, pagina: 1 });
  assert.equal(ler("pagina=1.5").pagina, 1);
});

test("trocar de jogo mantém o horizonte quando ele existe e volta à primeira página", () => {
  const atual = { jogo: "tf2", horizonte: 30, pagina: 3 };
  assert.deepEqual(escreverCenario(atual, { jogo: "cs2" }), { jogo: "cs2", horizonte: "15", pagina: "1" });
  assert.deepEqual(escreverCenario({ ...atual, horizonte: 7 }, { jogo: "cs2" }), { jogo: "cs2", horizonte: "7", pagina: "1" });
  assert.deepEqual(escreverCenario(atual, { pagina: 4 }), { jogo: "tf2", horizonte: "30", pagina: "4" });
});

test("destaque só para quem paga a taxa com previsão recente", () => {
  assert.equal(podeDestacar({ cobre_taxa: true, desatualizada: false }), true);
  assert.equal(podeDestacar({ cobre_taxa: true, desatualizada: true }), false);
  assert.equal(podeDestacar({ cobre_taxa: false, desatualizada: false }), false);
});
