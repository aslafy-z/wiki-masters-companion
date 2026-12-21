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

const { readingFor, needsReport } = require("../extension/lib/parse.js");

test("a reading carries the refill time it implies", () => {
  assert.deepEqual(readingFor({ available: 3, max: 10, next: "1:30" }, 1000), {
    key: "3/10",
    deadline: 91000,
  });
  assert.deepEqual(readingFor({ available: 3, max: 10, next: null }, 1000), { key: "3/10", deadline: null });
});

test("reports the first reading and a changed count", () => {
  const last = { key: "3/10", deadline: 91000, sentAt: 0 };
  assert.equal(needsReport(null, { key: "3/10", deadline: 91000 }, 0, 60000), true);
  assert.equal(needsReport(last, { key: "2/10", deadline: 91000 }, 1000, 60000), true);
});

test("a countdown that runs as expected waits for the heartbeat", () => {
  const last = { key: "3/10", deadline: 91000, sentAt: 0 };
  assert.equal(needsReport(last, { key: "3/10", deadline: 92000 }, 30000, 60000), false);
  assert.equal(needsReport(last, { key: "3/10", deadline: 91000 }, 60000, 60000), true);
});

test("a countdown that restarts is reported at once", () => {
  const last = { key: "3/10", deadline: 91000, sentAt: 0 };
  assert.equal(needsReport(last, { key: "3/10", deadline: 600000 }, 30000, 60000), true);
  assert.equal(needsReport(last, { key: "3/10", deadline: null }, 30000, 60000), true);
});

const { trackCountdown } = require("../extension/lib/parse.js");

test("a new countdown text is taken as it is", () => {
  const { seen, next } = trackCountdown(null, "3:23", 10000);
  assert.equal(next, "3:23");
  assert.deepEqual(seen, { text: "3:23", deadline: 213000 });
});

test("the same text read later counts from when it was first seen", () => {
  const { seen } = trackCountdown(null, "3:23", 10000);
  const later = trackCountdown(seen, "3:23", 69000);
  assert.equal(later.next, "2:24");
  assert.equal(later.seen, seen);
});

test("a countdown seen past its end reads 0:00, and none clears it", () => {
  const { seen } = trackCountdown(null, "0:05", 0);
  assert.equal(trackCountdown(seen, "0:05", 9000).next, "0:00");
  assert.deepEqual(trackCountdown(seen, null, 9000), { seen: null, next: null });
});
