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

// A hidden Chrome tab redraws its countdown about once a minute, so the
// same text can be read long after it was drawn. A text is dated from when
// it was first seen (on the page's redraw), and later reads of it give the
// time left from then.
function trackCountdown(seen, text, now) {
  if (!text) return { seen: null, next: null };
  if (seen && seen.text === text) {
    const left = Math.max(0, Math.round((seen.deadline - now) / 1000));
    return { seen, next: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` };
  }
  const [m, sec] = text.split(":").map(Number);
  return { seen: { text, deadline: now + (m * 60 + (sec || 0)) * 1000 }, next: text };
}

// A reading as the content script compares them: the count, and the time
// (ms, Date.now() clock) at which the page says the next pack comes.
function readingFor(state, now) {
  const [m, sec] = (state.next || "").split(":").map(Number);
  const deadline = state.next && !Number.isNaN(m) ? now + (m * 60 + (sec || 0)) * 1000 : null;
  return { key: `${state.available}/${state.max}`, deadline };
}

// Sends a changed count or a countdown that no longer matches the last one
// sent (the page restarted it, say after a pack opened elsewhere) at once;
// a countdown running as expected only with the heartbeat.
var DEADLINE_SLACK_MS = 5000;

function needsReport(last, reading, now, heartbeatMs) {
  if (!last || reading.key !== last.key || now - last.sentAt >= heartbeatMs) return true;
  if ((reading.deadline === null) !== (last.deadline === null)) return true;
  return reading.deadline !== null && Math.abs(reading.deadline - last.deadline) > DEADLINE_SLACK_MS;
}

if (typeof module !== "undefined") module.exports = { parseCounter, isPromo, trackCountdown, readingFor, needsReport };
