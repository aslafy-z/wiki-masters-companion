#!/usr/bin/env bash
# Registers the tray as Chrome's native messaging host for the extension.
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
extension_id="ejgndcgheechcfgmiicpgbhbmcmkajbh"
dir="${HOME}/.config/google-chrome/NativeMessagingHosts"

mkdir -p "${dir}"
sed -e "s|@HOST_PATH@|${root}/host/wm-companion|" \
    -e "s|@EXTENSION_ID@|${extension_id}|" \
    "${root}/host/wikimasters.companion.json.in" > "${dir}/wikimasters.companion.json"

echo "Native host installed: ${dir}/wikimasters.companion.json"
echo "Load the extension in chrome://extensions (Developer mode, Load unpacked):"
echo "  ${root}/extension"
echo "Then add wiki-masters.com to chrome://settings/performance, \"Always keep these sites active\"."
