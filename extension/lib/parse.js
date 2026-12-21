// Pure text parsing shared by the content script and the Node tests.
// Classic script: MV3 content scripts cannot be ES modules. Top-level
// names use var/function so a second injection into the same page works.

var COUNT_RE = /(\d+)\s*\/\s*(\d+)\s*paquets? disponibles?/i;
var NEXT_RE = /Prochain dans\s*([\d:]+)/i;
// A sales pitch shows a price and a sales word; either alone also appears
// in Wikipedia text on cards.
var PRICE_RE = /\d+[,.]\d{2}\s*\$/;
var SALES_RE = /\bPRO\b|Offr|rabais|abonnement/i;

function parseCounter(text) {
  const count = text.match(COUNT_RE);
  if (!count) return null;
  const next = text.match(NEXT_RE);
  return { available: Number(count[1]), max: Number(count[2]), next: next ? next[1] : null };
}

function isPromo(text) {
  return PRICE_RE.test(text) && SALES_RE.test(text);
}

if (typeof module !== "undefined") module.exports = { parseCounter, isPromo };
