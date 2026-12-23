#!/bin/sh
# Adds Factory to the menu of the desktop, for this user only. It builds nothing.
# desktop/install.sh              adds or updates the entry
# desktop/install.sh --uninstall  removes it
set -eu
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
root=$(dirname -- "$here")
data="$HOME/.local/share"
entry="$data/applications/factory.desktop"
icon="$data/icons/hicolor/512x512/apps/factory.png"
program="$root/out/factory"

refresh() {
    if command -v update-desktop-database > /dev/null; then update-desktop-database -q "$data/applications" || :; fi
}

case "${1:-}" in
--uninstall)
    rm -f -- "$entry" "$icon"
    refresh
    echo "Factory is not in the menu now. Your jobs and your key stay."
    exit 0
    ;;
"") ;;
*)
    echo "Use: $0 [--uninstall]" >&2
    exit 2
    ;;
esac

if [ ! -x "$program" ]; then
    echo "There is no program at $program. Build it first: blood build factory.main -o out/factory" >&2
    exit 1
fi
case "$program$icon" in
*[\"\`\$\\%\&\|]*)
    echo "The path of Factory or of your home folder has a character that a menu entry cannot have." >&2
    exit 1
    ;;
esac

mkdir -p -- "$(dirname -- "$entry")" "$(dirname -- "$icon")"
cp -- "$here/factory.png" "$icon"
sed -e "s|@PROGRAM@|$program|" -e "s|@ICON@|$icon|" "$here/factory.desktop" > "$entry.new"
mv -- "$entry.new" "$entry"
refresh
echo "Factory is in the menu. The entry is $entry."
