#!/bin/sh
# Adds Abduct to the menu of the desktop, for this user only. It builds nothing.
# desktop/install.sh              adds or updates the entry
# desktop/install.sh --uninstall  removes it
set -eu
case "$(uname -s)" in Darwin) exec "$(dirname -- "$0")/install-macos.sh" "$@" ;; esac
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
root=$(dirname -- "$here")
data="$HOME/.local/share"
entry="$data/applications/abduct.desktop"
icon="$data/icons/hicolor/512x512/apps/abduct.png"
program="$root/out/abduct"

refresh() {
    if command -v update-desktop-database > /dev/null; then update-desktop-database -q "$data/applications" || :; fi
}

case "${1:-}" in
--uninstall)
    rm -f -- "$entry" "$icon"
    refresh
    echo "Abduct is not in the menu now. Your jobs and your key stay."
    exit 0
    ;;
"") ;;
*)
    echo "Use: $0 [--uninstall]" >&2
    exit 2
    ;;
esac

if [ ! -x "$program" ]; then
    echo "There is no program at $program. Build it first: blood build abduct.main -o out/abduct" >&2
    exit 1
fi
case "$program$icon" in
*[\"\`\$\\%\&\|]*)
    echo "The path of Abduct or of your home folder has a character that a menu entry cannot have." >&2
    exit 1
    ;;
esac

mkdir -p -- "$(dirname -- "$entry")" "$(dirname -- "$icon")"
cp -- "$here/abduct.png" "$icon"
sed -e "s|@PROGRAM@|$program|" -e "s|@ICON@|$icon|" "$here/abduct.desktop" > "$entry.new"
mv -- "$entry.new" "$entry"
refresh
echo "Abduct is in the menu. The entry is $entry."
