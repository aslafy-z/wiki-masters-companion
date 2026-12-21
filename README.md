# Wiki Masters companion

A GNOME tray icon that shows how many Wiki Masters packs are waiting, and
brings the game up in a small, clean browser window on demand. In that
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
- A browser installed natively: Google Chrome, Chromium, Brave, Edge,
  Vivaldi, or Firefox 139 or later (Snap and Flatpak builds cannot start
  the tray)
- Python 3 with PyGObject and `libayatana-appindicator`
- git

## Install

1. Run the installer. It gets the code into
   `~/.local/share/wiki-masters-companion` (or uses the clone it runs
   from), then asks which of the browsers it found to register the tray
   with:

   ```bash
   curl -fsSL https://raw.githubusercontent.com/aslafy-z/wiki-masters-companion/main/install.sh | bash
   ```

   From a clone: `./install.sh`. To skip the question, name the browsers:
   `./install.sh chromium brave`, or `all`.
2. Load the extension from the folder the installer printed:
   - Chromium browsers: in the extensions page, turn on Developer mode,
     click "Load unpacked" and pick `extension/`. Recommended: in the
     performance settings, add `wiki-masters.com` to "Always keep these
     sites active". Without it the browser freezes the hidden game tab, and
     the star shows an estimate (marked "≈") from the refill rule until
     you open the small window; with it, the star shows the page's real
     count.
   - Firefox only installs add-ons signed by Mozilla. Each push to `main`
     signs one as unlisted (published nowhere) and puts it in the `edge`
     pre-release, named after its commit:

     ```bash
     gh release download edge -R aslafy-z/wiki-masters-companion -p '*.xpi'
     ```

     Or download it from the
     [edge release page](https://github.com/aslafy-z/wiki-masters-companion/releases/tag/edge).

     Install that file from `about:addons`, gear menu, "Install Add-on
     From File". To sign by hand instead, `./.mise/tasks/package` builds
     the `.xpi` into `dist/` for addons.mozilla.org, "Submit a New
     Add-on", "On your own"; bump `version` in `extension/manifest.json`
     first. For a quick try without signing, `about:debugging`, "Load
     Temporary Add-on", `extension/manifest.json` works until Firefox
     restarts. Firefox warns about the `key` field, which only Chrome
     reads (it fixes the Chrome extension id).
3. One browser at a time: each running browser starts its own tray icon.

## Use

- The tab lives in a collapsed "WM" group at the far left of the tab
  strip. The star in the top bar shows the packs available.
- Middle click on the star, or its first menu item ("Ouvrir des
  paquets", "Cacher" while open), opens the small window; again puts
  the tab back in the group. "Ouvrir le site complet" opens the site in a
  new tab of its own; the watched tab stays on the packs page. Closing the small window also puts the tab back.
- In the window: right side = next card, "Continuer" on the last card,
  then a click anywhere opens the next pack; left side = previous card;
  the middle of the card = details. The zone under the pointer lights up
  and steps aside while the details or the game's bot test are open.
- From 9/10 the star turns amber, with a notification at 9/10 and at 10/10.
- "Minuteur dans la barre" in the menu shows or hides the time to the
  next pack next to the star. The choice is kept in
  `~/.config/wiki-masters/companion.json`.
- "Code source sur GitHub" in the menu opens this repository.

Log: `~/.local/state/wiki-masters/companion.log`, capped at 1 MB plus one
older file (`companion.log.1`).

## Development

`./.mise/tasks/test` (or `mise run test`) runs the extension's Node tests
and the host's and installer's Python tests. The tasks in `.mise/tasks/`
are plain scripts: mise is optional. The design is in `docs/design.md`.

The `firefox-edge` workflow runs the tests, sets the version to
`0.1.<run number>` (Firefox accepts digits only), signs the add-on with
`web-ext sign --channel unlisted` and replaces the `edge` pre-release. It
reads the repository secrets `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`, an
API key pair from addons.mozilla.org:

```bash
gh secret set AMO_JWT_ISSUER -R aslafy-z/wiki-masters-companion
```

```bash
gh secret set AMO_JWT_SECRET -R aslafy-z/wiki-masters-companion
```

## License

MIT, see `LICENSE`.
