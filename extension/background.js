// Owns one Wiki Masters tab in a collapsed "WM" group at the far left,
// relays its pack counter to the tray, and moves it into a small popup
// window and back when the tray asks.

// Chrome runs this as a service worker; Firefox as a background page that
// already loaded lib/zones.js from the manifest.
if (typeof importScripts === "function") importScripts("lib/zones.js");

const HOST = "wikimasters.companion";
const URL = "https://www.wiki-masters.com/pulls";
const MATCH = ["https://www.wiki-masters.com/*", "https://wiki-masters.com/*"];
const GROUP = { title: "WM", color: "purple", collapsed: true };
const DEFAULT_SIZE = { width: 440, height: 600 };
// Bumped when the default changes, so an older remembered size is dropped.
const SIZE_KEY = "popupSize.v2";

let port = null;
let lastState = null;
let toggling = false;
// Set when the player quits the tray: no restart until the next worker load.
let quitting = false;
// Whether the small window showed packs since it opened (auto-close).
let popupPacksSeen = false;

// Session storage survives service worker restarts, not browser restarts.
// The tray's menu follows the small window, so every change of it is sent.
const session = {
  get: () => chrome.storage.session.get(["tabId", "homeWindowId", "popupWindowId", "stopped"]),
  set: (patch) => {
    if ("popupWindowId" in patch) send({ type: "window", open: patch.popupWindowId != null });
    return chrome.storage.session.set(patch);
  },
};

// Changes on every extension load (session storage is cleared then), not on
// a worker restart. A content script left over from an earlier load still
// answers pings but cannot report; its stale generation gives it away.
async function generation() {
  const { generation: current } = await chrome.storage.session.get("generation");
  if (current) return current;
  const fresh = crypto.randomUUID();
  await chrome.storage.session.set({ generation: fresh });
  return fresh;
}

function send(msg) {
  try {
    if (port) port.postMessage(msg);
  } catch (_) {
    port = null;
  }
}

function log(msg) {
  console.log("[wmc]", msg);
  send({ type: "log", msg });
}

function connect() {
  port = chrome.runtime.connectNative(HOST);
  port.onMessage.addListener((msg) => {
    if (msg.type === "quit") {
      quitting = true;
      return;
    }
    const action = { toggle, open, full: showFull }[msg.type];
    if (!action) return;
    // Clicks that arrive while a toggle runs are dropped, not queued.
    if (toggling) return log("toggle ignored: one is already running");
    toggling = true;
    // A Chrome call that never settles must not freeze later clicks.
    const watchdog = setTimeout(() => {
      log("toggle still running after 5 s, accepting clicks again");
      toggling = false;
    }, 5000);
    action()
      .catch((e) => log("toggle failed: " + e.message))
      .finally(() => {
        clearTimeout(watchdog);
        toggling = false;
      });
  });
  port.onDisconnect.addListener(() => {
    console.warn("[wmc] host disconnected", chrome.runtime.lastError?.message);
    port = null;
    if (!quitting) setTimeout(connect, 5000);
  });
  if (lastState) send(lastState);
  session.get().then(({ popupWindowId }) => send({ type: "window", open: popupWindowId != null }));
}

async function groupTab(tabId, windowId) {
  const tab = await chrome.tabs.get(tabId);
  let groupId = tab.groupId;
  if (groupId === chrome.tabGroups.TAB_GROUP_ID_NONE) {
    const [existing] = await chrome.tabGroups.query({ windowId, title: GROUP.title });
    groupId = existing
      ? await chrome.tabs.group({ tabIds: [tabId], groupId: existing.id })
      : await chrome.tabs.group({ tabIds: [tabId], createProperties: { windowId } });
  }
  await chrome.tabGroups.update(groupId, GROUP);
  const pinned = await chrome.tabs.query({ windowId, pinned: true });
  await chrome.tabGroups.move(groupId, { index: pinned.length });
}

async function isOwnedCandidate(tab) {
  const win = await chrome.windows.get(tab.windowId);
  if (win.type === "popup") return true;
  if (tab.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE) return false;
  const group = await chrome.tabGroups.get(tab.groupId);
  return group.title === GROUP.title;
}

// The owned tab: the stored id, else a Wiki Masters tab in a popup or in the
// WM group (after a browser restart). The player's own tabs never match.
async function findTab() {
  const { tabId } = await session.get();
  if (tabId != null) {
    try {
      return await chrome.tabs.get(tabId);
    } catch (_) {}
  }
  for (const tab of await chrome.tabs.query({ url: MATCH })) {
    if (await isOwnedCandidate(tab)) {
      await session.set({ tabId: tab.id });
      return tab;
    }
  }
  return null;
}

async function homeWindow() {
  const { homeWindowId } = await session.get();
  if (homeWindowId != null) {
    try {
      const win = await chrome.windows.get(homeWindowId);
      if (win.type === "normal") return win.id;
    } catch (_) {}
  }
  try {
    return (await chrome.windows.getLastFocused({ windowTypes: ["normal"] })).id;
  } catch (_) {
    return (await chrome.windows.create({ focused: false })).id;
  }
}

async function openInGroup() {
  const windowId = await homeWindow();
  const tab = await chrome.tabs.create({ url: URL, active: false, windowId });
  // Stored first, so the page's hello finds it owned.
  await session.set({ tabId: tab.id, homeWindowId: windowId, stopped: false });
  await groupTab(tab.id, windowId);
  await chrome.tabs.update(tab.id, { autoDiscardable: false });
  log("opened tab " + tab.id);
  // Chrome freezes hidden tabs unless the site is kept active; say so once.
  setTimeout(() => {
    chrome.tabs
      .get(tab.id)
      .then((t) => {
        if (t.frozen) log(`tab ${t.id} is frozen: add wiki-masters.com to chrome://settings/performance, "Always keep these sites active"`);
      })
      .catch(() => {});
  }, 10000);
  return tab;
}

// Chrome injects manifest content scripts only into pages loaded after the
// extension; a tab adopted at install or reload gets them injected here.
async function ensureContent(tab) {
  if (tab.status !== "complete") return;
  const timeout = new Promise((resolve) => setTimeout(() => resolve(false), 1000));
  const ping = chrome.tabs.sendMessage(tab.id, { type: "ping" }).catch(() => false);
  if ((await Promise.race([ping, timeout])) === (await generation())) return;
  const injected = await withTimeout(
    Promise.all([
      chrome.scripting.insertCSS({ target: { tabId: tab.id }, files: ["compact.css"] }),
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ["lib/parse.js", "lib/zones.js", "content.js"],
      }),
    ]),
    3000,
  );
  log(injected ? "content script injected into tab " + tab.id : "injection into tab " + tab.id + " timed out");
}

// Chrome may hold calls into a hidden tab (collapsed group) until it shows;
// such calls must never block the companion.
function withTimeout(promise, ms) {
  const timeout = new Promise((resolve) => setTimeout(() => resolve(null), ms));
  return Promise.race([promise.then((v) => v ?? true), timeout]);
}

async function ensureTab() {
  const tab = await findTab();
  if (!tab) return openInGroup();
  const win = await chrome.windows.get(tab.windowId);
  if (win.type === "normal") {
    await groupTab(tab.id, win.id);
    await session.set({ homeWindowId: win.id });
  } else {
    // Adopted inside a popup (after a reload): it is the small window.
    const { popupWindowId } = await session.get();
    if (popupWindowId !== win.id) {
      await session.set({ popupWindowId: win.id });
      chrome.tabs.sendMessage(tab.id, { type: "compact", on: true }).catch(() => {});
    }
  }
  await chrome.tabs.update(tab.id, { autoDiscardable: false });
  return tab;
}

async function toggle() {
  const tab = await ensureTab();
  const win = await chrome.windows.get(tab.windowId);
  if (win.type === "popup") return bringHome(tab);

  const { [SIZE_KEY]: popupSize } = await chrome.storage.local.get(SIZE_KEY);
  const popup = await chrome.windows.create({
    tabId: tab.id,
    type: "popup",
    focused: true,
    ...DEFAULT_SIZE,
    ...popupSize,
  });
  // The page reports only changes, so a count already known when the
  // window opens is not sent again: start from it.
  [popupPacksSeen] = closeAfter(false, lastState?.available);
  await session.set({ popupWindowId: popup.id, homeWindowId: win.id });
  chrome.tabs.sendMessage(tab.id, { type: "compact", on: true }).catch(() => {});
  // Visible now: a tab adopted at install gets its content script here.
  chrome.tabs.get(tab.id).then(ensureContent).catch((e) => log("content check failed: " + e.message));
  log(`tab ${tab.id} in popup ${popup.id}, ${lastState?.available ?? "?"} packs, auto-close ${popupPacksSeen ? "armed" : "off"}`);
}

// From a notification: show the small window, never put it away.
async function open() {
  const tab = await ensureTab();
  const win = await chrome.windows.get(tab.windowId);
  if (win.type === "popup") {
    await chrome.windows.update(win.id, { focused: true });
    return;
  }
  await toggle();
}

// Every pack opened: put the small window away, unless a click got there first.
async function autoClose() {
  // Still 0 after the delay: not a passing value as a pack reveal starts.
  if (toggling || lastState?.available !== 0) return;
  const tab = await findTab();
  if (!tab) return;
  const win = await chrome.windows.get(tab.windowId);
  if (win.type !== "popup") return;
  toggling = true;
  log("all packs opened, putting the small window away");
  try {
    await bringHome(tab);
  } finally {
    toggling = false;
  }
}

// From the tray: the game as the full site, in its tab of the main window.
// Activating it opens the WM group; leaving the tab collapses it again.
async function showFull() {
  let tab = await ensureTab();
  if ((await chrome.windows.get(tab.windowId)).type === "popup") {
    await bringHome(tab);
    tab = await findTab();
    if (!tab) return;
  }
  tab = await chrome.tabs.get(tab.id);
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
  log(`tab ${tab.id} shown in window ${tab.windowId}`);
}

chrome.tabs.onActivated.addListener(async ({ tabId, windowId }) => {
  const { tabId: owned } = await session.get();
  if (owned == null || tabId === owned) return;
  try {
    const tab = await chrome.tabs.get(owned);
    if (tab.windowId !== windowId || tab.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE) return;
    const group = await chrome.tabGroups.get(tab.groupId);
    if (!group.collapsed) await chrome.tabGroups.update(group.id, { collapsed: true });
  } catch (_) {
    // The tab or its group went away meanwhile.
  }
});

async function bringHome(tab) {
  const windowId = await homeWindow();
  const popupWindowId = tab.windowId;
  await chrome.windows.get(popupWindowId).then(saveSize).catch(() => {});
  // Moving its only tab out closes the popup; clear it first so the
  // close handler does not open a second page.
  await session.set({ popupWindowId: null });
  try {
    await chrome.tabs.move(tab.id, { windowId, index: -1 });
    await groupTab(tab.id, windowId);
    await session.set({ homeWindowId: windowId });
    chrome.tabs.sendMessage(tab.id, { type: "compact", on: false }).catch(() => {});
    log(`tab ${tab.id} back in window ${windowId}`);
  } catch (e) {
    log("move back refused (" + e.message + "), reopening the page in the group");
    await session.set({ tabId: null });
    await openInGroup();
    await chrome.windows.remove(popupWindowId);
  }
}

chrome.windows.onRemoved.addListener(async (windowId) => {
  const { popupWindowId } = await session.get();
  if (windowId !== popupWindowId) return;
  await session.set({ popupWindowId: null, tabId: null });
  log("small window closed, putting the page back in the group");
  openInGroup().catch((e) => log("reopen failed: " + e.message));
});

async function saveSize(win) {
  await chrome.storage.local.set({ [SIZE_KEY]: { width: win.width, height: win.height } });
}

// Firefox has no onBoundsChanged; there the size is saved when the window
// is put away (bringHome).
chrome.windows.onBoundsChanged?.addListener(async (win) => {
  const { popupWindowId } = await session.get();
  if (win.id === popupWindowId) await saveSize(win);
});

// Closing the owned tab in a normal window means "stop for now": it comes
// back at the next tray click or browser start.
chrome.tabs.onRemoved.addListener(async (tabId, info) => {
  const { tabId: owned, popupWindowId } = await session.get();
  if (tabId !== owned || info.windowId === popupWindowId) return;
  await session.set({ tabId: null, stopped: true });
  lastState = { type: "state", available: null, max: null, next: null };
  send(lastState);
  log("owned tab closed, stopped until the next tray click");
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!sender.tab) return;
  if (msg.type === "hello") {
    // Adoption first: after a restart session storage is empty until then.
    findTab()
      .then(() => Promise.all([session.get(), generation()]))
      .then(([{ tabId, popupWindowId }, gen]) => {
        const owned = sender.tab.id === tabId;
        reply({ owned, compact: owned && sender.tab.windowId === popupWindowId, generation: gen });
      })
      .catch(() => reply({ owned: false }));
    return true;
  }
  if (msg.type === "state") {
    session.get().then(({ tabId, popupWindowId }) => {
      if (sender.tab.id !== tabId) return;
      lastState = { type: "state", available: msg.available, max: msg.max, next: msg.next };
      send(lastState);
      if (sender.tab.windowId !== popupWindowId) return;
      let close;
      [popupPacksSeen, close] = closeAfter(popupPacksSeen, msg.available);
      if (close) setTimeout(autoClose, 1500);
    });
  }
});

// Registered so Chrome wakes the worker at browser start and after an
// update; the start-up work below runs on every wake.
chrome.runtime.onStartup.addListener(() => {});
chrome.runtime.onInstalled.addListener(() => {});

self.addEventListener("unhandledrejection", (e) => log("unhandled: " + (e.reason?.message || e.reason)));

connect();
log("worker started, version " + chrome.runtime.getManifest().version);
session.get().then(({ stopped }) => {
  if (stopped) return;
  // An extension reload leaves the tab with a dead copy of the content
  // script; inject a live one now (bounded, so a frozen tab cannot block).
  ensureTab()
    .then((tab) => chrome.tabs.get(tab.id))
    .then(ensureContent)
    .catch((e) => log("ensureTab failed: " + e.message));
});
