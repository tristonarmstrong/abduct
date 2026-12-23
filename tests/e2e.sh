#!/bin/sh
# Builds Factory and runs all end-to-end tests, 4 at the same time. It uses podman, but not GitHub or DeepSeek.
# To run some tests only: tests/e2e.sh ask stop
set -e
cd "$(dirname "$0")/.."
mkdir -p out
blood build factory.main -o out/factory
tests/box_image.sh > /dev/null
exec python3 tests/e2e.py "$@"
