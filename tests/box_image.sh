#!/bin/sh
# Builds the box image if it is absent, with the same name as the program uses. Prints the name.
set -eu
cd "$(dirname "$0")/.."
tag=$(python3 -c '
h = 14695981039346656037
for b in open("box/Containerfile", "rb").read():
    h = ((h ^ b) * 1099511628211) % 2**64
print("".join("0123456789abcdef"[(h >> (i * 4)) & 15] for i in range(16)))')
image="localhost/abduct-box:$tag"
podman image exists "$image" || podman build --tag "$image" --label abduct.app=1 --label "abduct.box=$tag" box >&2
echo "$image"
