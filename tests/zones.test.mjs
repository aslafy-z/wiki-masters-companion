import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { assignZones } = require("../extension/lib/zones.js");

const dot = { text: "", round: false };
const arrow = { text: "", round: true };

test("reveal row maps arrows and the bottom button", () => {
  assert.deepEqual(
    assignZones([arrow, dot, dot, dot, dot, dot, arrow, { text: "Encore 4 cartes", round: false }]),
    ["prev", null, null, null, null, null, "next", "continue"],
  );
});

test("last card keeps continue on Continuer", () => {
  assert.equal(assignZones([arrow, dot, arrow, { text: "Continuer", round: false }])[3], "continue");
});

test("packs page opens anywhere", () => {
  assert.deepEqual(assignZones([{ text: "Comment ça marche ?", round: false }, { text: "Ouvrir", round: false }]), [null, "open"]);
});

test("other pages get no zones", () => {
  assert.deepEqual(assignZones([{ text: "Mettre aux enchères", round: false }, dot]), [null, null]);
});

const { zoneTargets } = require("../extension/lib/zones.js");

test("right zone goes to next while it is enabled", () => {
  const t = zoneTargets([
    { zone: "prev", disabled: true },
    { zone: "next", disabled: false },
    { zone: "continue", disabled: true },
  ]);
  assert.deepEqual(t, { prev: null, next: 1, continue: null, open: null });
});

test("last card hands the right zone to continue", () => {
  const t = zoneTargets([
    { zone: "prev", disabled: false },
    { zone: "next", disabled: true },
    { zone: "continue", disabled: false },
  ]);
  assert.deepEqual(t, { prev: 0, next: null, continue: 2, open: null });
});

test("disabled open button gets no zone", () => {
  assert.deepEqual(zoneTargets([{ zone: "open", disabled: true }]), { prev: null, next: null, continue: null, open: null });
});

const { closeAfter } = require("../extension/lib/zones.js");

test("closes when the last pack has been opened in the window", () => {
  let seen = false;
  for (const a of [3, null, 2, null, 1, null]) [seen] = closeAfter(seen, a);
  assert.deepEqual(closeAfter(seen, 0), [true, true]);
});

test("does not close when the window opened at zero", () => {
  assert.deepEqual(closeAfter(false, 0), [false, false]);
});

const { zonesEnabled } = require("../extension/lib/zones.js");

test("zones only on the packs page", () => {
  assert.equal(zonesEnabled("/pulls"), true);
  assert.equal(zonesEnabled("/pulls/123"), true);
  assert.equal(zonesEnabled("/album"), false);
  assert.equal(zonesEnabled("/duels"), false);
});

const { forwardClick } = require("../extension/lib/zones.js");

test("forwards to a visible button that is topmost", () => {
  assert.equal(forwardClick({ present: true, disabled: false, overlay: false, inViewport: true, topmost: true }), true);
});

test("drops a click when something covers the visible button", () => {
  assert.equal(forwardClick({ present: true, disabled: false, overlay: false, inViewport: true, topmost: false }), false);
});

test("forwards to a button scrolled out of the small window", () => {
  assert.equal(forwardClick({ present: true, disabled: false, overlay: false, inViewport: false, topmost: false }), true);
});

test("drops a click under an overlay, a disabled or a missing button", () => {
  const ok = { present: true, disabled: false, overlay: false, inViewport: false, topmost: false };
  assert.equal(forwardClick({ ...ok, overlay: true }), false);
  assert.equal(forwardClick({ ...ok, disabled: true }), false);
  assert.equal(forwardClick({ ...ok, present: false }), false);
});
