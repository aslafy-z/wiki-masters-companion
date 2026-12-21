// Reads the pack counter the page shows, and in the small window cleans the
// page and lays click zones over the game's buttons. It never clicks, types
// or sends requests: every game action stays the player's own click.
// Uses parseCounter, isPromo, trackCountdown, readingFor, needsReport
// (lib/parse.js), assignZones, zoneTargets, zonesEnabled and forwardClick
// (lib/zones.js).
// Wrapped so a second injection into the same page does not redeclare.

(() => {
  // The counter goes out when it changes, or when the countdown jumps
  // (needsReport); a countdown that runs as expected only with the
  // heartbeat, since the tray counts it down itself.
  const HEARTBEAT_MS = 60000;
  // The newest copy in the page wins; older ones stop at their next wake-up.
  const instance = {};
  window.__wmcInstance = instance;
  let owned = false;
  let last = null;
  let countdown = null;
  let scheduled = false;
  let generation = null;
  let observer = null;
  let heartbeat = null;

  function current() {
    // chrome.runtime.id goes away when the extension reloads under this copy.
    if (window.__wmcInstance === instance && chrome.runtime?.id) return true;
    observer?.disconnect();
    clearInterval(heartbeat);
    removeEventListener("resize", onChange);
    return false;
  }

  function report() {
    if (!owned || !current()) return;
    const found = parseCounter((document.querySelector("main") || document.body).innerText);
    const now = Date.now();
    const state = found || { available: null, max: null, next: null };
    ({ seen: countdown, next: state.next } = trackCountdown(countdown, state.next, now));
    const reading = readingFor(state, now);
    if (!needsReport(last, reading, now, HEARTBEAT_MS)) return;
    last = { ...reading, sentAt: now };
    try {
      chrome.runtime.sendMessage({ type: "state", ...state }).catch(() => {});
    } catch {
      // Extension reloaded between the check and the send.
    }
  }

  function compact() {
    return document.documentElement.classList.contains("wmc-compact");
  }

  // Full-screen sales overlays are hidden; anything showing a card never is.
  // Re-checked on every pass, since the page reuses overlay nodes.
  function hidePromos() {
    for (const el of document.querySelectorAll("div.fixed.inset-0")) {
      const promo = isPromo(el.textContent) && !el.querySelector(".animate-card-flip, .card-frame");
      if (promo) el.setAttribute("data-wmc-hidden", "");
      else if (el.hasAttribute("data-wmc-hidden")) el.removeAttribute("data-wmc-hidden");
    }
  }

  // "Carte n / m" above the card: the dots already show the position.
  function hideCardCounter() {
    for (const el of document.querySelectorAll("main div:not([data-wmc-hidden])")) {
      if (/^Carte\s*\d+\s*\/\s*\d+$/.test(el.innerText.trim())) el.setAttribute("data-wmc-hidden", "");
    }
  }

  // Any visible full-screen layer (card details, the game's bot test).
  function overlayOpen() {
    return [...document.querySelectorAll("div.fixed.inset-0:not([data-wmc-hidden])")].some(
      (el) => el.getClientRects().length > 0,
    );
  }

  function removeLayer() {
    document.getElementById("wmc-zones")?.remove();
  }

  function markZones() {
    const buttons = [...document.querySelectorAll("main button")];
    const zones = zonesEnabled(location.pathname)
      ? assignZones(
          buttons.map((b) => ({
            text: b.innerText.trim(),
            round: b.classList.contains("w-12") && b.classList.contains("h-12") && b.classList.contains("rounded-full"),
          })),
        )
      : buttons.map(() => null);
    buttons.forEach((b, i) => {
      if (zones[i]) {
        if (b.dataset.wmcZone !== zones[i]) b.dataset.wmcZone = zones[i];
      } else if (b.dataset.wmcZone) {
        delete b.dataset.wmcZone;
      }
    });
    syncZoneLabels();
  }

  const CHEVRON = { prev: "‹", next: "›", continue: "✓", open: "", fav: "" };
  const FAV = 'main button[aria-label^="Ajouter aux favoris"]';

  // A label hands its click to its button only when that button is what the
  // player would hit on the bare page (forwardClick). Otherwise (an overlay,
  // a modal) the click is cancelled and the zones step aside.
  function guardClick(e) {
    const label = e.target.closest("label.wmc-zone");
    if (!label) return;
    const button = document.getElementById(label.htmlFor);
    const present = !!button && button.isConnected;
    const r = present ? button.getBoundingClientRect() : null;
    const x = r ? r.left + r.width / 2 : -1;
    const y = r ? r.top + r.height / 2 : -1;
    const inViewport = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight;
    const hit = inViewport ? document.elementsFromPoint(x, y).find((el) => !el.closest("#wmc-zones")) : null;
    const ok = forwardClick({
      present,
      disabled: present && button.disabled,
      overlay: overlayOpen(),
      inViewport,
      topmost: !!hit && (hit === button || button.contains(hit)),
    });
    if (ok) keepScroll(button);
    if (!ok) {
      e.preventDefault();
      e.stopPropagation();
      const why = !present
        ? "button gone"
        : button.disabled
          ? "button disabled"
          : overlayOpen()
            ? "overlay open"
            : `button covered by ${hit ? hit.tagName.toLowerCase() + "." + [...hit.classList].slice(0, 3).join(".") : "nothing"}`;
      pageLog(`click on ${label.dataset.zone} dropped: ${why}`);
      if (overlayOpen()) removeLayer();
      onChange();
    }
  }

  // Handing the click on also focuses the button, and the browser scrolls a
  // button below the small window's fold (Continuer, Ouvrir) into view.
  // The view is put back where the player saw it.
  function keepScroll(button) {
    const saved = [];
    for (let el = button.parentElement; el; el = el.parentElement) {
      if (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth) {
        saved.push([el, el.scrollTop, el.scrollLeft]);
      }
    }
    const root = document.scrollingElement;
    if (root) saved.push([root, root.scrollTop, root.scrollLeft]);
    const restore = () => {
      for (const [el, top, left] of saved) {
        if (el.scrollTop !== top) el.scrollTop = top;
        if (el.scrollLeft !== left) el.scrollLeft = left;
      }
    };
    // Once right after the click, once after a smooth scroll would settle.
    setTimeout(restore, 0);
    setTimeout(restore, 200);
  }

  function pageLog(msg) {
    try {
      chrome.runtime.sendMessage({ type: "log", msg }).catch(() => {});
    } catch {
      // Extension reloaded under this copy.
    }
  }

  // One <label for> per active zone; the browser hands a click on it to the
  // button as the player's own click. Labels are updated in place, never
  // replaced: replacing the one under the pointer drops its hover (a blink)
  // and loses a click whose press and release land on different elements.
  // The right side is one label whose zone turns from next to continue.
  function syncZoneLabels() {
    const marked = [...document.querySelectorAll("main button[data-wmc-zone]")];
    const covered = overlayOpen();
    const targets = covered ? {} : zoneTargets(marked.map((b) => ({ zone: b.dataset.wmcZone, disabled: b.disabled })));
    const wanted = Object.entries(targets).filter(([, i]) => i !== null);
    // The card's favourite star gets its own label over it, above the side
    // zones, so they can run the full height.
    const star = covered ? null : document.querySelector(FAV);
    const starBox = star && star.getClientRects().length ? star.getBoundingClientRect() : null;
    if (starBox && wanted.length) {
      marked.push(star);
      wanted.push(["fav", marked.length - 1]);
    }
    if (!wanted.length) {
      removeLayer();
      return;
    }
    let layer = document.getElementById("wmc-zones");
    if (!layer) {
      layer = document.createElement("div");
      layer.id = "wmc-zones";
      layer.addEventListener("click", guardClick, true);
      document.body.append(layer);
    }
    const slots = new Set();
    for (const [zone, i] of wanted) {
      const button = marked[i];
      if (!button.id) {
        const id = "wmc-target-" + zone;
        document.getElementById(id)?.removeAttribute("id");
        button.id = id;
      }
      const slot = zone === "next" || zone === "continue" ? "right" : zone;
      slots.add(slot);
      let label = layer.querySelector(`label[data-slot="${slot}"]`);
      if (!label) {
        label = document.createElement("label");
        label.className = "wmc-zone";
        label.dataset.slot = slot;
        layer.append(label);
      }
      if (label.dataset.zone !== zone) label.dataset.zone = zone;
      if (label.htmlFor !== button.id) label.htmlFor = button.id;
      if (label.textContent !== CHEVRON[zone]) label.textContent = CHEVRON[zone];
      if (zone === "fav") {
        const place = { left: starBox.left, top: starBox.top, width: starBox.width, height: starBox.height };
        for (const [k, v] of Object.entries(place)) {
          const px = Math.round(v) + "px";
          if (label.style[k] !== px) label.style[k] = px;
        }
      }
    }
    for (const label of layer.querySelectorAll("label.wmc-zone")) {
      if (!slots.has(label.dataset.slot)) label.remove();
    }
  }

  function clearMarks() {
    document.querySelectorAll("[data-wmc-hidden]").forEach((el) => el.removeAttribute("data-wmc-hidden"));
    document.querySelectorAll("[data-wmc-zone]").forEach((el) => delete el.dataset.wmcZone);
    removeLayer();
  }

  function setCompact(on) {
    document.documentElement.classList.toggle("wmc-compact", on);
    if (on) {
      hidePromos();
      hideCardCounter();
      markZones();
    } else {
      clearMarks();
    }
  }

  // A timer, not requestAnimationFrame: frames never run in a hidden tab.
  function onChange() {
    if (scheduled || !current()) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      report();
      if (compact()) {
        hidePromos();
        hideCardCounter();
        markZones();
      }
    }, 200);
  }

  function onMutation() {
    // An overlay that just appeared must not wait for the debounce.
    if (compact() && overlayOpen()) removeLayer();
    onChange();
  }

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (!owned || !current()) return;
    if (msg.type === "ping") reply(generation);
    if (msg.type === "compact") setCompact(msg.on);
  });

  chrome.runtime
    .sendMessage({ type: "hello" })
    .then((reply) => {
      if (!reply || !reply.owned || !current()) return;
      owned = true;
      generation = reply.generation;
      setCompact(reply.compact);
      observer = new MutationObserver(onMutation);
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      addEventListener("resize", onChange);
      heartbeat = setInterval(report, HEARTBEAT_MS);
      report();
    })
    .catch(() => {});
})();
