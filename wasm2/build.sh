#!/bin/sh
# Builds web2/klectr.wasm. Needs `blood` 0.0.19 and a wasm linker as new as Blood's LLVM.
# Linker: $BLOOD_WASM_LD (a wasm-ld), else the newest rust-lld from the rustup toolchains.
set -eu
here=$(cd "$(dirname "$0")" && pwd)

lld=${BLOOD_WASM_LD:-}
flavor=""
if [ -z "$lld" ]; then
    command -v rustup >/dev/null || { echo "set BLOOD_WASM_LD, or install rustup" >&2; exit 1; }
    best=0
    for tc in $(rustup toolchain list | awk '{print $1}'); do
        for f in "$(rustup run "$tc" rustc --print sysroot)"/lib/rustlib/*/bin/rust-lld; do
            [ -x "$f" ] || continue
            v=$("$f" -flavor wasm --version | sed -n 's/^LLD \([0-9]*\)\..*/\1/p')
            if [ "${v:-0}" -gt "$best" ]; then best=$v; lld=$f; fi
        done
    done
    [ -n "$lld" ] || { echo "no rust-lld found: set BLOOD_WASM_LD" >&2; exit 1; }
    flavor="-flavor wasm"
fi

# The wrapper keeps the memory below 4 MiB free for static state (see mem.blood). It has a stable path
# and content, because Blood links again when the script changes.
mkdir -p "$here/.blood"
wrapper="$here/.blood/wasm-ld.sh"
cat > "$wrapper.new" <<WRAP
#!/bin/sh
exec "$lld" $flavor "\$@" --global-base=4194304
WRAP
cmp -s "$wrapper.new" "$wrapper" && rm "$wrapper.new" || mv "$wrapper.new" "$wrapper"
chmod +x "$wrapper"

mkdir -p "$here/../web2"
cd "$here"
BLOOD_WASM_LD="$wrapper" blood build klectrfx --target wasm32-unknown-unknown --emit cdylib -o "$here/.blood/klectr.wasm"
# The server may read the file at any time: replace it in one step.
tmp="$here/../web2/.klectr.wasm.$$"
cp "$here/.blood/klectr.wasm" "$tmp"
chmod 644 "$tmp"
mv "$tmp" "$here/../web2/klectr.wasm"
ls -l "$here/../web2/klectr.wasm"
