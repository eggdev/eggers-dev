#!/usr/bin/env bash
# Builds the runner image from this checkout: the pins of pins.json, and
# mise.toml, the lockfile and each package.json in inputs/. Docker's layer
# cache rebuilds only what a changed input touches.
# Usage: build.sh [tag]. The default tag is eggers-dev-runner:current.
# See docs/contributing/setup/ci-runners.md.
set -euo pipefail

tag="${1:-eggers-dev-runner:current}"
here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/../.." && pwd)"
pins="$here/pins.json"
context="$(mktemp -d)"
trap 'rm -rf "$context"' EXIT

cp "$here/Dockerfile" "$here/entrypoint.sh" "$pins" "$context/"
mkdir "$context/inputs"
(cd "$root" && git ls-files -z -- mise.toml bun.lock bunfig.toml patches 'package.json' '*/package.json' \
  | xargs -0 cp --parents -t "$context/inputs")

docker build \
  --build-arg PLAYWRIGHT_VERSION="$(jq -er .playwright "$pins")" \
  -t "$tag" "$context"
