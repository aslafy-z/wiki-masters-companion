# Wiki Masters companion

A GNOME tray icon that shows how many Wiki Masters packs are waiting, and
brings the game up in a small, clean Chrome window on demand. In that
window, a click on the right goes to the next card, on the left to the
previous one, and on the card opens its details.

## What it never does

The site's rules ban bots, scripts and macros. The companion never
clicks, types, reloads or sends a request to the site, and never answers
the game's "not a bot" test. The click zones are `<label for>` elements
tied to the game's own buttons: the browser hands the player's click to
the button, and a click is dropped when anything covers that button.

## Requirements

- GNOME with the AppIndicator extension (`appindicatorsupport@rgcjonas.gmail.com`) enabled
- Google Chrome
- Python 3 with PyGObject and `libayatana-appindicator`
- [mise](https://mise.jdx.dev) for the tasks

## Install

1. `mise run install` registers the tray as Chrome's native messaging host.
2. In `chrome://extensions`, turn on Developer mode, click "Load unpacked"
   and pick the `extension/` folder.
3. In `chrome://settings/performance`, add `wiki-masters.com` to "Always
   keep these sites active". Without it Chrome freezes the hidden game tab
   and the tray can only estimate the count (shown with "≈").

## Use

- The tab lives in a collapsed "WM" group at the far left of the tab
  strip. The star in the top bar shows the packs available.
- Middle click on the star, or its first menu item, opens the small
  window; again puts the tab back in the group. Closing the window does
  the same.
- In the window: right side = next card, "Continuer" on the last card,
  then a click anywhere opens the next pack; left side = previous card;
  the middle of the card = details. The zone under the pointer lights up
  and steps aside while the details or the game's bot test are open.
- From 9/10 the star turns amber, with a notification at 9/10 and at 10/10.

Log: `~/.local/state/wiki-masters/companion.log`.

## Development

`mise run test` runs the extension's Node tests and the host's Python
tests. The design is in `docs/2026-12-21-companion-design.md`.
