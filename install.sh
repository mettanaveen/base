#!/bin/sh
# Base Desk installer for iPad and iPhone (iSH), Android (Termux), Mac and Linux.
# Finds your Obsidian vault, downloads the plugin and puts it in .obsidian/plugins.
# Your notes and settings are not touched.
# A vault can also be named: sh install.sh "/path/to/vault"
set -e
URL=https://github.com/mettanaveen/base/raw/main/download/base-desk.zip
MNT=${BASE_DESK_MNT:-/mnt}
say() { printf '%s\n' "$*"; }
stop() { say "$*"; exit 1; }

vaults() {
  # iSH: folders connected with mount
  for d in "$MNT"/*/; do if [ -d "$d.obsidian" ]; then say "${d%/}"; fi; done
  # Android: device storage
  for r in "$HOME/storage/shared" /sdcard; do
    if [ -d "$r" ]; then find "$r/" -maxdepth 5 -type d -name .obsidian 2>/dev/null | sed 's#/\.obsidian$##; s#//#/#g'; break; fi
  done
  # Mac and Linux: the list Obsidian keeps
  for j in "$HOME/Library/Application Support/obsidian/obsidian.json" "$HOME/.config/obsidian/obsidian.json" "$HOME/.var/app/md.obsidian.Obsidian/config/obsidian/obsidian.json"; do
    if [ -f "$j" ]; then
      grep -o '"path":"[^"]*"' "$j" | sed 's/^"path":"//; s/"$//' | while IFS= read -r p; do if [ -d "$p" ]; then say "$p"; fi; done
    fi
  done
}

if [ -n "$1" ]; then
  V=$1; [ -d "$V" ] || stop "This folder does not exist: $V"
else
  LIST=$(vaults | sort -u)
  [ -n "$LIST" ] || stop "No vault found. Make a vault in Obsidian first. On iPad and iPhone, connect it with the mount line in the README."
  N=$(say "$LIST" | wc -l | tr -d ' ')
  if [ "$N" = 1 ]; then V=$LIST
  else
    say "Which vault?"; say "$LIST" | awk '{ print "  " NR ") " $0 }'
    printf 'Type its number and press Enter: '
    { read -r K < /dev/tty; } 2>/dev/null || stop "Could not ask. Run it again with the vault's path at the end."
    case $K in ''|*[!0-9]*) stop "That is not a number. Nothing was changed." ;; esac
    V=$(say "$LIST" | awk -v k="$K" 'NR == k'); [ -n "$V" ] || stop "There is no vault $K. Nothing was changed."
  fi
fi

command -v unzip >/dev/null 2>&1 || stop "unzip is missing. On Android type: pkg install unzip"
T=$(mktemp -d); trap 'rm -r "${T:?}"' EXIT
say "Downloading Base Desk (8 MB)..."
get() { if command -v curl >/dev/null 2>&1; then curl -fsSL -o "$T/b.zip" "$URL"; else wget -q -O "$T/b.zip" "$URL"; fi; }
get || stop "The download did not work. Check the internet and try again. Nothing was changed."
unzip -q -o "$T/b.zip" -d "$T" || stop "The download is damaged. Try again. Nothing was changed."
[ -f "$T/base-desk/main.js" ] || stop "The download is not complete. Try again. Nothing was changed."
mkdir -p "$V/.obsidian/plugins"
cp -R "$T/base-desk" "$V/.obsidian/plugins/"
# An older copy in a folder with another name would keep running: bring it up to date as well
for m in "$V"/.obsidian/plugins/*/manifest.json; do
  d=${m%/manifest.json}
  if [ -f "$m" ] && [ "${d##*/}" != base-desk ] && grep -q '"id": *"base-desk"' "$m"; then
    cp "$T/base-desk/main.js" "$T/base-desk/styles.css" "$T/base-desk/manifest.json" "$d/"; say "Also updated the copy in ${d##*/}."
  fi
done
say "Done. Base Desk $(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$T/base-desk/manifest.json") is in: $V"
say "Now close Obsidian fully, open it, and turn on Base Desk in Settings, Community plugins."
