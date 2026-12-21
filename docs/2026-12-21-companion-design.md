# Wiki Masters companion: design

Date: 2026-12-21. Status: draft for owner approval. Spike: `../spike/`.

## Intent

The owner plays Wiki Masters (wiki-masters.com, a French card game built
on Wikipedia articles) during the work day. Packs refill over time, up to
10. The owner wants to know at a glance when packs are waiting, and to
open them in one click without hunting for the tab or losing focus on
work. The owner wants to see every card drawn: this is a way to play,
not a way to farm.

## Goals

- A tray icon in the GNOME top bar shows how many packs are available.
- One click on the icon brings the game up in a small, clean window; the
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

The spike proved approach 1: the tray followed the count from 5 down to 0
while the owner opened packs, `chrome.windows.create({tabId, type:
"popup"})` moved the grouped tab into a small window, and closing that
window let the extension reopen the page in its group.

## Design

### Parts

- **Extension** (Chrome MV3): background service worker, one content
  script and one stylesheet on `https://www.wiki-masters.com/*` and
  `https://wiki-masters.com/*`. Permissions: `tabs`, `tabGroups`,
  `nativeMessaging`, `storage`.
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
  above, on DOM changes and every 5 s. It sends `{available, max, next}`
  to the background only when the values change.
- A reading with no counter (pack reveal, other page) keeps the last
  known values. After 30 s without a counter the tray shows "unknown"
  and its status line says to open the window; this also covers an
  expired login (my call: the companion never logs in or reloads).
- Between readings the tray counts `next` down itself, so a throttled
  background tab (about one update per 10 s) still shows a smooth timer.

### Tray icon

- Icon with the available count as a label. Two looks: packs waiting
  (count above 0) and none waiting.
- The installed AppIndicator extension always opens the menu on a single
  left click when the item has one; only a double click (`Activate`) or a
  middle click (`SecondaryActivate`) reaches the program. The owner chose
  this fallback over a GNOME Shell extension: left click opens the menu,
  whose first item "Ouvrir en petit / remettre" toggles the window, and
  middle click toggles directly. The menu also shows the status line
  ("5/10 paquets · prochain 3:45") and "Quitter".
- Desktop notification once when the count reaches 10/10, since refills
  stop there (my call; the owner did not ask for notifications).

### Small window

- On left click, the extension moves the owned tab into a popup window:
  `chrome.windows.create({tabId, type: "popup", focused: true, width,
  height})`. Size defaults to 460 x 820 and is remembered from the last
  time the owner resized it.
- While the tab is in the popup, the content script sets the class
  `wmc-compact` on `<html>`. The stylesheet then hides every `nav`, the
  `.holiday-only` and `.holiday-snow` decorations, and full-screen
  overlays (`div.fixed.inset-0`) whose text is a sales pitch (`PRO`,
  `Offrir`, `rabais`, `abonnement`, a price). Overlays used by the pack
  reveal stay visible.
- A second left click, or closing the window, sends the tab back to the
  group. Chrome only moves tabs between normal windows, so `tabs.move`
  from a popup may be refused. If it is, the extension opens `/pulls` in
  the group (one page load, as a person reopening it would) and closes the
  popup. Closing the popup with its close button does the same, right
  away: that is how the owner ended the spike session.

### Installing

- A `mise` task installs the native host manifest at
  `~/.config/google-chrome/NativeMessagingHosts/<host>.json` and prints
  the extension path to load in `chrome://extensions` (developer mode,
  "Load unpacked"). The owner does that step by hand once.

## Left to the builder

- Tray host language and library; the spike's Python with
  AyatanaAppIndicator3 already provides the menu and the middle click.
- Icons, purple shade, notification wording (French, like the site).
- Code layout, tests, repo structure under `~/work/wiki-masters/`.
- The native host name (lowercase, dots allowed).
