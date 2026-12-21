import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { parseCounter, isPromo } = require("../extension/lib/parse.js");

test("parses count and next refill", () => {
  assert.deepEqual(
    parseCounter("Ouvrir\n5 / 10\npaquets disponibles\nProchain dans 7:36"),
    { available: 5, max: 10, next: "7:36" },
  );
});

test("full stock has no next refill", () => {
  assert.deepEqual(parseCounter("10 / 10\npaquets disponibles"), { available: 10, max: 10, next: null });
});

test("singular wording", () => {
  assert.equal(parseCounter("1 / 10 paquet disponible").available, 1);
});

test("no counter on other pages", () => {
  assert.equal(parseCounter("Mon album"), null);
});

test("promo overlays are recognised", () => {
  assert.equal(isPromo("WikiMasters PRO en cadeau … Dès 9,99 $"), true);
});

test("card text is not a promo", () => {
  assert.equal(isPromo("Carte rare : Paris"), false);
  assert.equal(isPromo("Professeur"), false);
});

test("promo needs a price and a sales word", () => {
  assert.equal(isPromo("WikiMasters PRO en cadeau. Offrez 1, 3, 6 ou 12 mois de PRO. Dès 9,99 $"), true);
  assert.equal(isPromo("Un abonnement est un contrat"), false);
  assert.equal(isPromo("Offrir des fleurs est une tradition"), false);
  assert.equal(isPromo("Le rabais fiscal de 1986"), false);
});
