# Wiki Masters companion: implementation plan

> For agentic workers: work task by task, in order. Steps use checkboxes
> (`- [ ]`). Each task ends with its own commit.

**Goal:** a GNOME tray icon that shows the Wiki Masters pack count and
moves the game tab into a small, clean Chrome window on demand, without
ever acting in the game.

**Architecture:** a Chrome MV3 extension owns one `/pulls` tab in a
collapsed "WM" group, reads the counter from the page text and sends it
over native messaging to a Python process that Chrome starts and that
draws the tray icon. The tray asks the extension to toggle the tab
between the group and a popup window; a stylesheet cleans the page only
inside that popup.

**Tech stack:** Chrome MV3 (service worker, content script), Node 26
built-in test runner for the extension's pure logic, Python 3.14 with
PyGObject (GTK 3) and AyatanaAppIndicator3, `unittest`, mise tasks.

**Spec:** `docs/2026-12-21-companion-design.md`. The spike in `spike/`
shows working versions of most calls; reuse freely, it is not the product.

## Global constraints

- Never click, type, reload on a timer, call the site's API or read
  network traffic. The only page load the companion causes is reopening
  `/pulls` when the owner puts the small window away or clicks the tray
  after closing the tab.
- Extension id stays `ejgndcgheechcfgmiicpgbhbmcmkajbh`: reuse the `key`
  from `spike/extension/manifest.json`. Never commit `*.pem`.
- Native host name: `wikimasters.companion`.
- Match origins: `https://www.wiki-masters.com/*`, `https://wiki-masters.com/*`.
  Owned tab URL: `https://www.wiki-masters.com/pulls`.
- Group: title `WM`, colour `purple`, collapsed, moved to index 0 (after
  pinned tabs).
- Popup default size 460 x 820; the last size the owner gives it is kept
  in `chrome.storage.local` under `popupSize`.
- Counter phrases: `N / M paquets disponibles`, `Prochain dans m:ss`.
  Refill period 10 minutes, cap 10 (the page's `M`).
- User-facing text in French. Code, comments, commits in English.
  Conventional commits with scope, one line, 72 characters max.

## Review focus

1. Chrome restarts, or the extension reloads, while the popup is open:
   stored ids are stale. The extension must find its tab again by URL in
   a popup or the WM group, not open a second one.
2. The owner navigates inside the small window (album, duels): the
   counter is gone. The tray keeps the last count, shows "inconnu" after
   30 s, and nothing navigates back. Pinned by `test_unknown_after_30s`.
3. The home window was closed while the popup was open: putting the tab
   back must use the last focused normal window, or create one.
4. The owner opens a Wiki Masters tab of their own: it is never grouped,
   moved or read (content script answers only for the owned tab).
5. The extension reconnects and Chrome starts a second host: the old
   tray must exit on stdin EOF, so only one icon ever shows. Pinned by
   `test_read_message_eof`.

---

### Task 1: Repo tooling and counter parsing

**Files:**
- Create: `mise.toml`, `extension/lib/parse.js`, `tests/parse.test.mjs`

**Interfaces:**
- Produces: `parseCounter(text: string) -> {available: number, max: number, next: string|null} | null`
  and `isPromo(text: string) -> boolean`, defined as globals in a classic
  script (MV3 content scripts cannot be modules) and also exported with
  `if (typeof module !== "undefined") module.exports = {...}` for Node.
- Produces: mise task `test` running `node --test tests/`. Task 2 adds
  `PYTHONPATH=host python3 -m unittest discover -s tests` to it (not
  before: unittest exits 5 when it finds no tests). Task 3 adds `install`.

- [ ] **Step 1: Write the failing tests** in `tests/parse.test.mjs`
  (load the file with `createRequire`):
  - `parseCounter("Ouvrir\n5 / 10\npaquets disponibles\nProchain dans 7:36")` deep-equals `{available: 5, max: 10, next: "7:36"}`.
  - `parseCounter("10 / 10\npaquets disponibles")` deep-equals `{available: 10, max: 10, next: null}`.
  - `parseCounter("1 / 10 paquet disponible")` gives `available: 1` (singular).
  - `parseCounter("Mon album")` is `null`.
  - `isPromo("WikiMasters PRO en cadeau … Dès 9,99 $")` is `true`; `isPromo("Offrir PRO à un ami")` is `true`; `isPromo("Carte rare : Paris")` is `false`; `isPromo("Professeur")` is `false` (word boundary on PRO).
- [ ] **Step 2:** `mise run test` fails: `parse.js` missing.
- [ ] **Step 3:** Implement both in `extension/lib/parse.js`. Regexes as in
  `spike/extension/content.js`: `/(\d+)\s*\/\s*(\d+)\s*paquets? disponibles?/i`,
  `/Prochain dans\s*([\d:]+)/i`, promo `/\bPRO\b|Offrir|rabais|abonnement|\d+[,.]\d{2}\s*\$/`.
- [ ] **Step 4:** `mise run test` passes.
- [ ] **Step 5:** Commit `feat(extension): parse pack counter and promo text`.

### Task 2: Host protocol and pack state

**Files:**
- Create: `host/wm_companion/__init__.py`, `host/wm_companion/framing.py`,
  `host/wm_companion/state.py`, `tests/test_framing.py`, `tests/test_state.py`

**Interfaces:**
- Produces: `read_message(stream: BinaryIO) -> dict | None` (None on EOF
  or short read) and `write_message(stream: BinaryIO, msg: dict) -> None`
  (4-byte little-endian length, then UTF-8 JSON).
- Produces: `class PackState` with `update(reading: dict | None, now: float) -> None`
  and `view(now: float) -> View`, where `View` is a dataclass
  `(label: str, status: str, ready: bool, unknown: bool)`, and
  `take_full_notice() -> bool` (True once per arrival at the cap, then
  False until the count drops below the cap again).
- Message types, extension to host: `{"type": "state", "available", "max", "next"}`
  (`available` null when the page shows no counter) and `{"type": "log", "msg"}`.
  Host to extension: `{"type": "toggle"}`.

- [ ] **Step 1: Write the failing tests.**
  - `test_round_trip`: `write_message` then `read_message` on a `BytesIO` returns the same dict, including `"é"`.
  - `test_read_message_eof`: empty stream and a 2-byte stream both return `None`.
  - `test_counts_down_locally`: `update({"available": 3, "max": 10, "next": "3:00"}, now=0)`; `view(60).status` is `"3/10 paquets · prochain 2:00"`, `label == "3"`, `ready is True`.
  - `test_refill_predicted_label`: after `next` reaches 0 with no new reading, status shows `"prochain 0:00"`, never negative.
  - `test_null_keeps_last`: a reading with `available: None` at `now=5` keeps `label == "3"`.
  - `test_unknown_after_30s`: last counter at `now=0`, null readings after; `view(29).unknown is False`, `view(31).unknown is True` with `status == "Compteur inconnu · ouvre la fenêtre"` and `label == "?"`.
  - `test_zero_not_ready`: `available: 0` gives `ready is False`.
  - `test_full_notice_once`: two readings at `10/10` give `take_full_notice()` True then False; `9/10` then `10/10` gives True again.
- [ ] **Step 2:** Add the Python run to the `test` task; `mise run test`
  fails on imports.
- [ ] **Step 3:** Implement `framing.py` and `state.py` (stdlib only; `next`
  parsed as `m:ss` into a deadline `now + seconds`).
- [ ] **Step 4:** `mise run test` passes.
- [ ] **Step 5:** Commit `feat(host): add native messaging framing and pack state`.

### Task 3: Tray icon and install task

**Files:**
- Create: `host/wm_companion/tray.py`, `host/wm-companion` (executable,
  `#!/usr/bin/python3`, adds `host/` to `sys.path`, calls `tray.main()`),
  `host/wikimasters.companion.json.in`
- Modify: `mise.toml` (task `install`)

**Interfaces:**
- Consumes: `read_message`, `write_message`, `PackState` from Task 2.
- Produces: process contract for Task 4: Chrome starts `host/wm-companion`
  with the extension origin as its argument; it exits on stdin EOF.

- [ ] **Step 1:** Implement `tray.py` from `spike/host/wm_tray.py`:
  indicator id `wiki-masters-companion`, icons `starred-symbolic` (ready)
  and `non-starred-symbolic`; menu order: "Ouvrir en petit / remettre"
  (also the secondary-activate target, for middle click), status line
  (insensitive), separator, "Quitter". A 1 s `GLib.timeout_add_seconds`
  refreshes from `PackState.view(time.monotonic())`. When
  `take_full_notice()` is True, send a notification with
  `Gio.Notification` or `notify-send "Wiki Masters" "10/10 paquets : la recharge est en pause"`.
  Log to `$XDG_STATE_HOME/wiki-masters/companion.log` (default
  `~/.local/state`), never to stdout.
- [ ] **Step 2:** Task `install` renders the `.json.in` (absolute path to
  `host/wm-companion`, origin `chrome-extension://ejgndcgheechcfgmiicpgbhbmcmkajbh/`)
  into `~/.config/google-chrome/NativeMessagingHosts/wikimasters.companion.json`,
  removes the spike's `wikimasters.companion.spike.json`, and prints the
  extension folder to load in `chrome://extensions`.
- [ ] **Step 3: Verify:** `printf '' | host/wm-companion; echo $?` prints `0`
  and the log shows a start line then "stdin closed". Then run the host
  with a fed state message
  (`python3 -c` writing one framed `{"type":"state","available":4,"max":10,"next":"5:00"}` into its stdin, kept open 5 s)
  and check in the top bar that the icon shows `4`.
- [ ] **Step 4:** Commit `feat(host): add tray icon and install task`.

### Task 4: Extension

**Files:**
- Create: `extension/manifest.json`, `extension/background.js`,
  `extension/content.js`, `extension/compact.css`

**Interfaces:**
- Consumes: `parseCounter`, `isPromo` (listed before `content.js` in the
  manifest's `content_scripts.js`); host name and messages from Task 2.
- Content script to background: `{"type": "hello"}` → reply
  `{"owned": boolean, "compact": boolean}`; `{"type": "state", ...}` only
  when `owned`. Background to content: `{"type": "compact", "on": boolean}`.

- [ ] **Step 1:** `manifest.json` from the spike, name
  "Wiki Masters companion", version `0.1.0`, same `key`, permissions
  `tabs`, `tabGroups`, `nativeMessaging`, `storage`.
- [ ] **Step 2:** `background.js`, starting from the spike, with these
  changes from the design:
  - owned tab found by stored id, else by URL among tabs in a popup or in
    a group titled `WM`; the owner's own Wiki Masters tabs are ignored;
  - group `WM`, purple, collapsed, `chrome.tabGroups.move(groupId, {index: 0})`;
  - on startup create the tab only if none is found;
  - owned tab closed by the owner in a normal window: do nothing until
    the next toggle;
  - popup size read from and written to `popupSize`
    (`chrome.windows.onBoundsChanged` for the popup window);
  - putting back: try `tabs.move` to the home window (else last focused
    normal window, else a new normal window), re-group; on refusal, open
    `/pulls` in the group and close the popup; closing the popup does the
    same right away;
  - forward every host message `toggle`, reconnect the native port 5 s
    after a disconnect.
- [ ] **Step 3:** `content.js` and `compact.css` from the spike, reading
  through `parseCounter`/`isPromo`, sending `available: null` when the
  counter is absent, and doing nothing at all when `hello` says not owned.
- [ ] **Step 4: Verify** with `node --check` on both scripts and
  `mise run test`.
- [ ] **Step 5:** Commit `feat(extension): own the WM tab and compact window`.

### Task 5: Check in Chrome and document

**Files:**
- Modify: `README.md` (install, use, what it never does), remove `spike/`
- Modify: `docs/2026-12-21-companion-design.md` only if behaviour changed

- [ ] **Step 1:** `mise run install`; the owner reloads the extension from
  `extension/` in `chrome://extensions` (the spike extension removed).
- [ ] **Step 2:** Walk this list with the owner, reading the log after each:
  icon shows the count; group `WM` collapsed at the far left; menu item
  and middle click both open the small window, clean (no nav, snow,
  PRO popup); opening a pack keeps the count steady during the reveal;
  closing the window puts the tab back; a second toggle from the menu
  puts it back too; the popup reopens at its last size; review focus
  items 1, 3 and 4 by hand.
- [ ] **Step 3:** Update `README.md`, delete `spike/`, commit
  `docs(readme): document install and use`.
