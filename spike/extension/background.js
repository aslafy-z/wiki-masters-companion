// Keeps one Wiki Masters tab in its own collapsed group, relays the pack
// counter to the tray, and moves the tab into a small popup window and back.

const HOST = "wikimasters.companion.spike";
const URL = "https://www.wiki-masters.com/pulls";
const MATCH = ["https://www.wiki-masters.com/*", "https://wiki-masters.com/*"];
const POPUP = { width: 460, height: 820 };

let port = null;
let lastState = null;

function send(msg) {
  try { port && port.postMessage(msg); } catch (_) {}
}

function log(msg) {
  console.log("[wmc]", msg);
  send({ type: "log", msg });
}

function connect() {
  port = chrome.runtime.connectNative(HOST);
  port.onMessage.addListener((msg) => {
    if (msg.type === "toggle") toggle().catch((e) => log("toggle failed: " + e.message));
  });
  port.onDisconnect.addListener(() => {
    console.warn("[wmc] host disconnected", chrome.runtime.lastError?.message);
    port = null;
    setTimeout(connect, 5000);
  });
  if (lastState) send(lastState);
}

async function store(patch) { await chrome.storage.session.set(patch); }
async function load() { return chrome.storage.session.get(["tabId", "homeWindowId", "popupWindowId"]); }

async function groupTab(tabId, windowId) {
  const groupId = await chrome.tabs.group({ tabIds: [tabId], createProperties: { windowId } });
  await chrome.tabGroups.update(groupId, { title: "Wiki Masters", color: "purple", collapsed: true });
}

async function findTab() {
  const { tabId } = await load();
  if (tabId != null) {
    try { return await chrome.tabs.get(tabId); } catch (_) {}
  }
  const [tab] = await chrome.tabs.query({ url: MATCH });
  return tab || null;
}

async function ensureTab() {
  let tab = await findTab();
  if (!tab) {
    const win = await chrome.windows.getLastFocused({ windowTypes: ["normal"] });
    tab = await chrome.tabs.create({ url: URL, active: false, windowId: win.id });
    log("created tab " + tab.id);
  }
  const win = await chrome.windows.get(tab.windowId);
  if (win.type === "normal" && tab.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE) {
    await groupTab(tab.id, win.id);
  }
  await chrome.tabs.update(tab.id, { autoDiscardable: false });
  await store({ tabId: tab.id, ...(win.type === "normal" ? { homeWindowId: win.id } : {}) });
  return tab;
}

async function toggle() {
  const tab = await ensureTab();
  const win = await chrome.windows.get(tab.windowId);
  if (win.type === "normal") {
    await store({ homeWindowId: win.id });
    const popup = await chrome.windows.create({ tabId: tab.id, type: "popup", focused: true, ...POPUP });
    await store({ popupWindowId: popup.id });
    log(`moved tab ${tab.id} into popup ${popup.id} (type=${popup.type})`);
    chrome.tabs.sendMessage(tab.id, { type: "compact", on: true }).catch(() => {});
    return;
  }
  await bringHome(tab);
}

async function bringHome(tab) {
  const { homeWindowId } = await load();
  try {
    await chrome.tabs.move(tab.id, { windowId: homeWindowId, index: -1 });
    await groupTab(tab.id, homeWindowId);
    await store({ popupWindowId: null });
    chrome.tabs.sendMessage(tab.id, { type: "compact", on: false }).catch(() => {});
    log(`moved tab ${tab.id} back to window ${homeWindowId}`);
  } catch (e) {
    log("move back refused: " + e.message + "; reopening the page in the group");
    await store({ popupWindowId: null, tabId: null });
    const fresh = await chrome.tabs.create({ url: URL, active: false, windowId: homeWindowId });
    await groupTab(fresh.id, homeWindowId);
    await store({ tabId: fresh.id });
    await chrome.windows.remove(tab.windowId);
  }
}

chrome.windows.onRemoved.addListener(async (windowId) => {
  const { popupWindowId } = await load();
  if (windowId !== popupWindowId) return;
  log("popup closed by the user; reopening the page in the group");
  await store({ popupWindowId: null, tabId: null });
  ensureTab().catch((e) => log("reopen failed: " + e.message));
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!sender.tab) return;
  if (msg.type === "hello") {
    load().then(({ popupWindowId }) => reply({ compact: sender.tab.windowId === popupWindowId }));
    return true;
  }
  if (msg.type === "state") {
    lastState = { ...msg, at: Date.now() };
    send(lastState);
  }
});

connect();
ensureTab().catch((e) => log("ensureTab failed: " + e.message));
