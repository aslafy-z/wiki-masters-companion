// Reads the pack counter the page shows and toggles the compact look.
// It never clicks, types or sends requests: the page stays the player's.

const PROMO = /\bPRO\b|Offrir|rabais|abonnement|\d+[,.]\d{2}\s*\$/;
let last = "";

function readState() {
  const text = (document.querySelector("main") || document.body).innerText;
  const count = text.match(/(\d+)\s*\/\s*(\d+)\s*paquets? disponibles?/i);
  const next = text.match(/Prochain dans\s*([\d:]+)/i);
  return {
    available: count ? Number(count[1]) : null,
    max: count ? Number(count[2]) : null,
    next: next ? next[1] : null,
    path: location.pathname,
  };
}

function report() {
  const state = readState();
  const key = JSON.stringify(state);
  if (key === last) return;
  last = key;
  chrome.runtime.sendMessage({ type: "state", ...state }).catch(() => {});
}

// Full-screen overlays whose text is a sales pitch; pack reveal overlays stay.
function hidePromos() {
  if (!document.documentElement.classList.contains("wmc-compact")) return;
  for (const el of document.querySelectorAll("div.fixed.inset-0")) {
    if (!el.hasAttribute("data-wmc-hidden") && PROMO.test(el.innerText)) {
      el.setAttribute("data-wmc-hidden", "");
    }
  }
}

function setCompact(on) {
  document.documentElement.classList.toggle("wmc-compact", on);
  if (on) hidePromos();
  else document.querySelectorAll("[data-wmc-hidden]").forEach((el) => el.removeAttribute("data-wmc-hidden"));
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "compact") setCompact(msg.on);
});

new MutationObserver(() => {
  report();
  hidePromos();
}).observe(document.body, { childList: true, subtree: true, characterData: true });

setInterval(report, 5000);
report();
chrome.runtime.sendMessage({ type: "hello" }).then((r) => r && setCompact(r.compact)).catch(() => {});
