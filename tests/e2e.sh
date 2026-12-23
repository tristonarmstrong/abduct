#!/bin/sh
# Builds Factory and runs all end-to-end tests. It uses podman, but not GitHub or DeepSeek.
# To run some tests only: tests/e2e.sh ask stop
set -e
cd "$(dirname "$0")/.."
mkdir -p out
blood build factory.main -o out/factory
exec python3 tests/e2e.py "$@"
