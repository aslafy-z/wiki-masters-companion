# Wiki Masters companion: design

## Intent

The owner plays Wiki Masters (wiki-masters.com, a French card game built
on Wikipedia articles) during the work day. Packs refill over time, up to
10. The owner wants to know at a glance when packs are waiting, and to
open them in one click without hunting for the tab or losing focus on
work. The owner wants to see every card drawn: this is a way to play,
not a way to farm.

## Goals

- A tray icon in the GNOME top bar shows how many packs are available.
- One action on the icon (middle click, or the menu's first item) brings the game up in a small, clean window; the
  owner opens a card or the whole pack there with the game's own buttons.
- The game runs in the owner's real Chrome, in their logged-in session.
- The small window shows only the game: no site navigation, seasonal
  decoration or sales popups.

## Non-goals

- Opening packs, clicking, typing or any input on the owner's behalf.
- Multiple accounts, other browsers, other operating systems.
- Statistics, card collection views, or anything beyond the packs page.

## Anti-goals

The site's rules (wiki-masters.com/rules, section 3) ban bots, scripts and
macros that play or open packs, and ban modifying, reverse-engineering or
intercepting traffic. Sanctions go up to a permanent ban (/terms, section
6). The companion fails if it does any of these, even if it works:

- sends a request to the site that the page itself would not send;
- reads or alters network traffic, or calls the site's API;
- clicks, reloads on a timer, or triggers game actions;
- makes the account look automated in any other way.

Hiding page elements with CSS in the small window is cosmetic and is the
one accepted grey zone. The owner chose it knowing that.

## Constraints

- GNOME Shell 51 on Wayland, two monitors. The AppIndicator extension
  (`appindicatorsupport@rgcjonas.gmail.com`) is enabled, so
  StatusNotifierItem tray icons show. A Wayland client cannot choose its
  window position: GNOME places the small window, on the active monitor.
- Google Chrome (default browser), native Wayland. The extension is
  loaded unpacked with a fixed `key`, so its id stays
  `ejgndcgheechcfgmiicpgbhbmcmkajbh` across reloads.
- Firefox 139 or later runs the same extension: the manifest also lists
  the background as page scripts (Firefox has no extension service
  worker) and fixes the id `wiki-masters-companion@aslafy-z`. Firefox
  has no `windows.onBoundsChanged`, so there the small window's size is
  saved when it is put away. Its host manifest lives in
  `~/.mozilla/native-messaging-hosts/` and names the extension with
  `allowed_extensions`. Release Firefox installs only Mozilla-signed
  add-ons. The `firefox-edge` workflow signs it as unlisted on each push
  to `main` (version `0.1.<run number>`, digits only) and replaces the
  `edge` pre-release, whose file name carries the commit id. Installing
  it stays a manual step, like a sideloaded app: the manifest has no
  `update_url`, so Firefox never fetches updates. `.mise/tasks/package` builds the
  same `.xpi` for signing by hand.
- The packs page is `https://www.wiki-masters.com/pulls`. Its text reads
  `N / 10 paquets disponibles` and `Prochain dans m:ss`. During a pack
  reveal this text is gone for about a second.
- The page raises its own counter without a reload: in the spike, the
  idle grouped tab went from 0 to 1 when the timer ran out, and the timer
  restarted at 10:00. One pack refills every 10 minutes.
- The page layout is Tailwind with an `md:` breakpoint: below 768 px wide
  the side navigation is replaced by a bottom navigation bar.

## Approaches

1. **Extension + native host tray (chosen).** A Chrome extension owns one
   game tab in a collapsed group, reads the counter from the page text and
   sends it over native messaging to a local process that draws the tray
   icon. A click moves that same tab into a popup window. Exact count, no
   extra requests, the tab is already loaded and logged in. Cost: an
   extension to load by hand, and a content script on the site.
2. **Local timer only.** The tray counts down from the last time the owner
   said they opened packs. Never touches the site, but drifts from reality
   and needs manual input. Rejected: the owner wanted the real state.
3. **Polling the site in the background.** Rejected: it is the automated
   traffic the rules ban.

A throwaway spike proved approach 1: the tray followed the count from 5 down to 0
while the owner opened packs, `chrome.windows.create({tabId, type:
"popup"})` moved the grouped tab into a small window, and closing that
window let the extension reopen the page in its group.

## Design

### Parts

- **Extension** (MV3, Chrome and Firefox): background script, one content
  script and one stylesheet on `https://www.wiki-masters.com/*` and
  `https://wiki-masters.com/*`. Permissions: `tabs`, `tabGroups`,
  `nativeMessaging`, `storage`, `scripting`.
- **Tray host**: a local program Chrome starts as the native messaging
  host when the extension connects. It is also the tray icon. It exits
  when Chrome closes the connection, so the icon exists only while Chrome
  runs.

### The owned tab and its group

- The extension owns exactly one tab. On startup it creates it at
  `/pulls`, in the last focused normal window, in the background.
- The tab sits in a tab group titled **WM**, collapsed, moved to the far
  left of the tab strip (`chrome.tabGroups.move(groupId, {index: 0})`;
  Chrome keeps pinned tabs before it). Colour: purple (builder's call).
- The tab is marked `autoDiscardable: false` so Memory Saver does not
  unload it.
- Wiki Masters tabs the owner opens themself are left alone: not grouped,
  not read.
- If the owner closes the owned tab in the main window, the extension
  reopens it only at the next tray click or browser start (a closed tab
  there means "stop for now"; my call). Closing the small window is
  different: it means "put it back", see below.

### Reading the count

- The content script reads `main.innerText` and matches the two phrases
  above on DOM changes (MutationObserver, debounced 200 ms with a timer).
  It sends `{available, max, next}` when the count changes.
- A reading with no counter (pack reveal, other page) keeps the last
  known values. Before any reading the tray shows "?" and its status line
  says to open the window. 150 s without a reading turns the count into
  an estimate (below); this also covers an expired login (the companion
  never logs in or reloads).
- The content script sends the count when it changes (DOM observer, no
  polling) and a heartbeat with `next` once a minute. Between them the
  tray counts `next` down itself. Chrome freezes the
  hidden tab in the collapsed group (seen 10 s after reopening it:
  `frozen=true`), so readings stop until the page is shown again. The tray
  then carries the count forward with the refill rule (one pack per 10
  minutes, up to the page's cap), marks it "≈", and the next real reading
  replaces it. The 10/10 notification also fires on the estimate. The same
  estimate starts as soon as a refill is due while readings flow (owner's
  choice): a hidden Chrome tab redraws about once a minute, so the page
  shows the new pack up to a minute late.

### Tray icon

- Icon with the available count and the time to the next pack as its
  label (`2 · 7:41`); the tray extension has no tooltips, so the timer
  lives in the bar. The menu's "Minuteur dans la barre" check item hides
  it (the count stays), saved in `$XDG_CONFIG_HOME/wiki-masters/companion.json`.
  Two looks: packs waiting
  (count above 0) and none waiting.
- The installed AppIndicator extension always opens the menu on a single
  left click when the item has one; only a double click (`Activate`) or a
  middle click (`SecondaryActivate`) reaches the program. The owner chose
  this fallback over a GNOME Shell extension: left click opens the menu,
  whose first item toggles the window ("Ouvrir des paquets", or "Cacher"
  while it is open; the extension sends each change), and
  middle click toggles directly. "Ouvrir le site complet" opens the site in
  a new normal tab of the main window, left alone like any tab the owner
  opens: browsing the album or duels in the owned tab would take it off
  the packs page and blind the counter. The menu
  also shows the status line
  ("5/10 paquets · prochain 3:45") and "Quitter".
- From 9/10 the star turns full-colour, amber one below the cap and red
  at the cap (`host/icons/wm-alert.svg`, `wm-full.svg`); the count stays
  in the label. Every icon is square: the AppIndicator extension draws an
  icon 1.5 times wider than tall from a user-writable path as a fixed
  image and never clears it, so a wide icon stays under every later one.
- Every icon is a file under `host/icons/`, the plain stars included
  (`wm-ready-symbolic.svg`, `wm-idle-symbolic.svg`, recoloured by the
  shell): the AppIndicator extension does not redraw a theme icon name
  set after a file icon, which left the amber 9 in the bar.
- Desktop notifications, once per fill: at 9/10 ("bientôt plein") and at
  10/10 ("la recharge est en pause"); only the 10/10 one when both are
  crossed at once. Opening packs below a threshold arms it again. They
  also fire on an estimated count. Each notice closes the previous one, and
  a click on it opens the small window (or focuses it).

### Small window

- On toggle, the extension moves the owned tab into a popup window:
  `chrome.windows.create({tabId, type: "popup", focused: true, width,
  height})`. Size defaults to 440 x 600 (the page without its bottom controls) and is remembered from the last
  time the owner resized it.
- While the tab is in the popup, the content script sets the class
  `wmc-compact` on `<html>`. The stylesheet then hides every `nav` and
  the `.holiday-only` and `.holiday-snow` decorations. The content script
  hides full-screen overlays (`div.fixed.inset-0`) whose text is a sales
  pitch (a price together with `PRO`, `Offr`, `rabais` or `abonnement`),
  re-checked on every change; an overlay showing a card is never hidden.
- When the count drops to 0 in the small window after it showed packs,
  and is still 0 1.5 s later, the window puts itself away (owner's
  request). Opening it at 0 never closes it.
- A second toggle, or closing the window, sends the tab back to the
  group. Chrome only moves tabs between normal windows, so `tabs.move`
  from a popup may be refused. If it is, the extension opens `/pulls` in
  the group (one page load, as a person reopening it would) and closes the
  popup. Closing the popup with its close button closes its tab, and the
  extension opens `/pulls` again in the group.

### Click zones in the small window

The owner asked to play by clicking anywhere: right side for the next
card, left side for the previous one, the card itself for its details,
and the end of a pack chaining into the next one.

- The companion never generates clicks: a scripted click is marked
  untrusted and is exactly what the rules ban. Instead, the owner's real
  click is handed to the game's own button (checked: the button receives
  it with `isTrusted` true). One click is still one game action.
- The content script marks the game's buttons with `data-wmc-zone`
  (`prev`, `next`, `continue`, `open`) and lays `<label for>` elements
  over the page, one per active zone, in a `#wmc-zones` layer at the end
  of `<body>`. A click on a label is handed by the browser to its button
  as the player's own click. Pseudo-elements on the buttons do not work:
  the page's layout traps `position: fixed` inside them.
  - left 38 %: `prev` (first round arrow button);
  - right 38 %: `next` (last round arrow button) while enabled, then
    `continue` (the bottom button, "Continuer" on the last card);
  - the whole window: `open` (the "Ouvrir" button of the packs page).
  Side zones run the full height; the card's favourite star gets its own
  label placed over it, above them; the middle 24 % is left to the card
  (details) and the dots.
- Any visible full-screen layer (`div.fixed.inset-0`: the card details,
  the game's bot test) removes the zones until it closes.
- A label hands its click on only when its button is attached, enabled,
  no such layer is open, and, when the button is on screen, nothing covers
  its centre. The bottom button sits below the small window's visible
  area, so for it the layer check is the guard. Otherwise the click is
  cancelled.
- Also hidden in the small window (owner's choice): the notifications
  bell, the WikiBidous shop button, the "Carte n / m" text, and the look
  of the arrows and the bottom button, which stay in place and clickable
  as the zones' targets. The dots stay as the position marker.
- Each zone shows itself on hover: a soft accent glow from its edge with a
  chevron (‹ previous, › next, ✓ continue, a centred glow for open),
  stronger while pressed. No glow under the pointer means the card.
- The page's own swipe on the card keeps working.
- The game shows a "not a bot" test every 10 cards. It stays visible
  above the zones and is never hidden, answered or skipped: the owner
  passes it.
- End of a pack: a click on the right is "Continuer", the next click
  anywhere is "Ouvrir". Two clicks, two actions; never one click for two.
- Recorded layout (2026-12-21, 428 x 755 window): arrows are
  `button.w-12.h-12.rounded-full`, dots `button.w-3.h-3`, card
  `.animate-card-flip`.

### Installing

- `install.sh` (also runnable as `curl ... | bash`) gets the code when it
  is not run from a clone and checks the tray's Python dependencies.
  `.mise/tasks/install` then writes the native host manifest to
  `<config>/<browser>/NativeMessagingHosts/<host>.json` for the browsers
  the owner picks among those found (asked on the terminal, or named as
  arguments), and prints the extension path to load ("Load unpacked").
  The owner does that step by hand once. Recommended, not required: adding
  `wiki-masters.com` to `chrome://settings/performance`, "Always keep
  these sites active". With it the hidden tab was not frozen and kept
  reporting (checked 2026-12-21); without it the tray shows estimates
  while the tab is hidden.

## Builder's calls

- Tray host in Python with AyatanaAppIndicator3 (menu and middle click)
  and D-Bus notifications.
- Group colour purple; notification wording in French, like the site.
- Native host name `wikimasters.companion`.
- Log at `$XDG_STATE_HOME/wiki-masters/companion.log` (default
  `~/.local/state`), with the extension's `ext:` lines.
