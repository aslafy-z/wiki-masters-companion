// Picks which game buttons become the large click zones of the small window.
// Each button is described as {text, round}; round means the 48 px arrow.
// Classic script: MV3 content scripts cannot be ES modules. Top-level
// names use var/function so a second injection into the same page works.

var CONTINUE_RE = /^(Continuer|Encore \d+ cartes?)/;

function assignZones(buttons) {
  const zones = buttons.map((b) => {
    if (CONTINUE_RE.test(b.text)) return "continue";
    if (b.text === "Ouvrir") return "open";
    return null;
  });
  const arrows = buttons.flatMap((b, i) => (b.round ? [i] : []));
  if (arrows.length >= 2) {
    zones[arrows[0]] = "prev";
    zones[arrows[arrows.length - 1]] = "next";
  }
  return zones;
}

// Which marked button each click zone points at: enabled buttons only, and
// the right side belongs to "next" until it is disabled on the last card.
function zoneTargets(entries) {
  const pick = (zone) => {
    const i = entries.findIndex((e) => e.zone === zone && !e.disabled);
    return i === -1 ? null : i;
  };
  const next = pick("next");
  return { prev: pick("prev"), next, continue: next === null ? pick("continue") : null, open: pick("open") };
}

// Auto-close of the small window: [packsSeen, close] after a reading. It
// closes once the count drops to 0 after the window showed packs, never
// when it was opened with none.
function closeAfter(packsSeen, available) {
  if (available === null || available === undefined) return [packsSeen, false];
  if (available > 0) return [true, false];
  return [packsSeen, packsSeen];
}

// Zones belong to the packs page; elsewhere (album, duels) the round
// buttons mean something else.
function zonesEnabled(pathname) {
  return pathname === "/pulls" || pathname.startsWith("/pulls/");
}

// Whether a zone hands its click to the button. Never under an overlay or
// to a disabled button. A button on screen must be topmost at its centre;
// one scrolled out of the small window (the bottom button) cannot be hit
// tested, and the overlay check is what guards it.
function forwardClick({ present, disabled, overlay, inViewport, topmost }) {
  if (!present || disabled || overlay) return false;
  return inViewport ? topmost : true;
}

if (typeof module !== "undefined") module.exports = { assignZones, zoneTargets, closeAfter, zonesEnabled, forwardClick };
