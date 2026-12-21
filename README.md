# Wiki Masters companion

A GNOME tray icon that shows how many Wiki Masters packs are waiting, and
brings the game up in a small, clean Chrome window on demand. The player
opens the packs with the game's own buttons: the companion never clicks,
reloads or sends requests, in line with the site's rules against bots and
scripts.

Status: design approved, implementation plan next. Not usable yet.

## Layout

- `docs/2026-12-21-companion-design.md`: the design (intent, rules,
  behaviour, constraints).
- `docs/plans/2026-12-21-companion.md`: the implementation plan.
- `spike/`: throwaway test that proved the approach (Chrome MV3
  extension, native messaging host that is also the tray icon). Kept for
  reference; it is not the product.

## Requirements

GNOME with the AppIndicator extension enabled, Google Chrome, Python 3
with PyGObject and libayatana-appindicator.
