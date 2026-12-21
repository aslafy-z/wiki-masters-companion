#!/usr/bin/env bash
# Installs the Wiki Masters companion: gets the code if needed, checks the
# tray's dependencies, then registers the tray with the browsers you pick.
#
#   curl -fsSL https://raw.githubusercontent.com/aslafy-z/wiki-masters-companion/main/install.sh | bash
#   ./install.sh [browser...]          from a clone
#
# Browsers: chrome, chromium, brave, edge, vivaldi, or all; asked otherwise.
# WMC_DIR sets where the code goes (default ~/.local/share/wiki-masters-companion).
set -euo pipefail

# Everything runs from main, so a download cut short runs nothing.
main() {
  local repo="${WMC_REPO:-https://github.com/aslafy-z/wiki-masters-companion.git}"
  local dir="${WMC_DIR:-${XDG_DATA_HOME:-${HOME}/.local/share}/wiki-masters-companion}"
  local self="${BASH_SOURCE[0]:-}"

  if [[ -n "${self}" && -f "${self}" && -x "$(dirname "${self}")/.mise/tasks/install" ]]; then
    dir="$(cd "$(dirname "${self}")" && pwd)"
  elif [[ -d "${dir}/.git" ]]; then
    echo "Updating ${dir}"
    git -C "${dir}" pull --ff-only --quiet
  else
    command -v git >/dev/null || { echo "git is needed to get the code." >&2; exit 1; }
    echo "Getting the code into ${dir}"
    git clone --quiet "${repo}" "${dir}"
  fi

  if ! python3 -c 'import gi; gi.require_version("Gtk", "3.0"); gi.require_version("AyatanaAppIndicator3", "0.1")' 2>/dev/null; then
    echo "Warning: the tray needs Python 3 with PyGObject, GTK 3 and libayatana-appindicator." >&2
  fi

  "${dir}/.mise/tasks/install" "$@"
}

main "$@"
