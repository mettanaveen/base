#!/bin/sh
# Puts the Base Pen test into your vault. Notes, settings and Base Desk are not touched.
# A vault can also be named: sh get.sh "/path/to/vault"
set -e
URL=${BASE_PEN_URL:-https://github.com/mettanaveen/base/raw/main/pen-test}
stop() { echo "$*"; exit 1; }
V=$1
if [ -z "$V" ]; then
  for d in "${BASE_DESK_MNT:-/mnt}"/*/; do if [ -d "$d.obsidian" ]; then [ -z "$V" ] || stop "There is more than one vault. Put the one you want at the end, in quotes."; V=${d%/}; fi; done
fi
[ -n "$V" ] && [ -d "$V/.obsidian" ] || stop "No vault found. On iPad first type these two lines and choose your vault in the window that opens:  mkdir -p /mnt/base   and then   mount -t ios . /mnt/base"
T=$(mktemp -d); trap 'rm -r "${T:?}"' EXIT
for f in main.js styles.css manifest.json; do
  if command -v curl >/dev/null 2>&1; then curl -fsSL -o "$T/$f" "$URL/$f"; else wget -q -O "$T/$f" "$URL/$f"; fi || stop "The download did not work. Nothing was changed. Try again."
  [ -s "$T/$f" ] || stop "The download is not complete. Nothing was changed. Try again."
done
P="$V/.obsidian/plugins/base-pen-test"; mkdir -p "$P"; cp "$T/main.js" "$T/styles.css" "$T/manifest.json" "$P/"
echo "Done: $P"
echo "Close Obsidian fully, open it, and turn on Base Pen test in Settings, Community plugins."
