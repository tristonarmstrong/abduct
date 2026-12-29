#!/bin/sh
# Installs Abduct.app in ~/Applications, for this user only. It builds nothing.
# The app has its own copy of the program, the UI and the box folder, so run this again after each build.
# desktop/install-macos.sh              adds or updates the app
# desktop/install-macos.sh --uninstall  removes it
set -eu
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P)
root=$(dirname -- "$here")
app="$HOME/Applications/Abduct.app"

case "${1:-}" in
--uninstall)
    rm -rf -- "$app"
    echo "Abduct.app is removed. Your jobs and your key stay."
    exit 0
    ;;
"") ;;
*)
    echo "Use: $0 [--uninstall]" >&2
    exit 2
    ;;
esac

if ! file -b "$root/out/abduct" 2> /dev/null | grep -q Mach-O; then
    echo "There is no macOS program at $root/out/abduct. Build it first: blood build abduct.main -o out/abduct" >&2
    exit 1
fi

mkdir -p -- "$HOME/Applications"
work=$(mktemp -d "$HOME/Applications/.abduct-new.XXXXXX")
trap 'rm -rf -- "$work"' EXIT
new="$work/Abduct.app/Contents"
mkdir -p "$new/MacOS" "$new/Resources/out" "$work/icon.iconset"
cp "$root/out/abduct" "$new/Resources/out/abduct"
cp -R "$root/box" "$root/web2" "$new/Resources/"
for size in 16 32 128 256; do
    sips -z $size $size "$here/abduct.png" --out "$work/icon.iconset/icon_${size}x$size.png" > /dev/null
    sips -z $((size * 2)) $((size * 2)) "$here/abduct.png" --out "$work/icon.iconset/icon_${size}x$size@2x.png" > /dev/null
done
iconutil -c icns "$work/icon.iconset" -o "$new/Resources/abduct.icns"

# The launcher ends at once, so each click on the app starts the program again. A second start only opens the window.
cat > "$new/MacOS/launch" << 'END'
#!/bin/sh
export PATH="$PATH:/opt/homebrew/bin:/opt/zerobrew/bin:/usr/local/bin"
resources=$(CDPATH= cd -- "$(dirname -- "$0")/../Resources" && pwd -P)
mkdir -p "$HOME/Library/Logs"
exec >> "$HOME/Library/Logs/Abduct.log" 2>&1 < /dev/null
# Containers need the virtual machine of Podman. After a restart of the Mac it can be off.
if [ "$(podman machine inspect --format '{{.State}}' 2> /dev/null)" = stopped ]; then podman machine start; fi
# With its own process group, the program continues when the launcher ends.
set -m
"$resources/out/abduct" &
END
chmod 755 "$new/MacOS/launch"

cat > "$new/Info.plist" << 'END'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleExecutable</key><string>launch</string>
    <key>CFBundleIconFile</key><string>abduct</string>
    <key>CFBundleIdentifier</key><string>com.klectr.abduct</string>
    <key>CFBundleName</key><string>Abduct</string>
    <key>CFBundlePackageType</key><string>APPL</string>
    <key>CFBundleShortVersionString</key><string>0.1.0</string>
    <key>LSUIElement</key><true/>
</dict>
</plist>
END
plutil -lint -s "$new/Info.plist"
codesign --force --sign - "$work/Abduct.app" 2> /dev/null
rm -rf -- "$app"
mv -- "$work/Abduct.app" "$app"
echo "Abduct is installed: $app"
