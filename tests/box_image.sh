#!/bin/sh
# Builds the box image if it is absent, with the same name as the program uses. Prints the name.
set -eu
cd "$(dirname "$0")/.."
# The same as box_tag in src/box.blood: every file in box/, sorted by path, with NUL separators.
tag=$(python3 -c '
import os
h = 14695981039346656037
def feed(data):
    global h
    for b in data:
        h = ((h ^ b) * 1099511628211) % 2**64
files = []
for d, _, names in os.walk("box"):
    for n in names:
        p = os.path.join(d, n)
        if os.path.isfile(p) and not os.path.islink(p):
            files.append(os.path.relpath(p, "box").replace(os.sep, "/"))
for rel in sorted(files, key=lambda s: s.encode("utf-8")):
    feed(rel.encode("utf-8")); feed(b"\0")
    feed(open(os.path.join("box", rel), "rb").read()); feed(b"\0")
print("".join("0123456789abcdef"[(h >> (i * 4)) & 15] for i in range(16)))')
image="localhost/abduct-box:$tag"
podman image exists "$image" || podman build --tag "$image" --label abduct.app=1 --label "abduct.box=$tag" box >&2
echo "$image"
