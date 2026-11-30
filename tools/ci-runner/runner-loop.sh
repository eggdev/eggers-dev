#!/usr/bin/env bash
# Keeps one self-hosted runner slot busy: it asks GitHub for a just-in-time
# runner config, runs one job in a fresh container, and starts over. The
# container and its Docker volume go away after each job.
# Usage: runner-loop.sh <slot number>. See docs/contributing/setup/ci-runners.md.
set -euo pipefail

slot="${1:?Give the slot number.}"
repo="${RUNNER_REPO:-eggdev/eggers-dev}"
image="${RUNNER_IMAGE:-eggers-dev-runner:current}"
settings="$(dirname "$0")/slot.env"
prefix="eggers-dev-ci-$(hostname -s)-$slot"
container="eggers-dev-ci-$slot"

# A runner whose container died before it took a job stays registered and
# offline. Only this slot's own runners are removed.
remove_stale() {
  gh api --paginate "repos/$repo/actions/runners?per_page=100" \
    --jq ".runners[] | select(.status == \"offline\" and (.name | startswith(\"$prefix-\"))) | .id" \
    | while read -r id; do
      gh api -X DELETE "repos/$repo/actions/runners/$id" > /dev/null || true
    done
}

while true; do
  # install.sh writes the size of a slot. Each job reads it again.
  RUNNER_CPUS=6
  RUNNER_MEMORY=16g
  # shellcheck source=/dev/null
  [ -f "$settings" ] && . "$settings"
  docker rm -f -v "$container" > /dev/null 2>&1 || true
  remove_stale || true
  if ! jit="$(gh api -X POST "repos/$repo/actions/runners/generate-jitconfig" \
    -f name="$prefix-$(date +%s)" \
    -F runner_group_id=1 \
    -f 'labels[]=self-hosted' -f 'labels[]=linux' -f 'labels[]=ARM64' -f 'labels[]=eggers-dev-ci' \
    -f work_folder=_work \
    --jq .encoded_jit_config)"; then
    echo "GitHub gave no runner config. Trying again in 60 s." >&2
    sleep 60
    continue
  fi
  # No host directory is mounted, so a job sees no checkout, no .env.local and
  # no host Docker. --privileged lets the container run its own Docker daemon.
  # Chromium needs more shared memory than Docker's 64 MB.
  printf '%s\n' "$jit" | docker run --rm -i \
    --name "$container" \
    --privileged \
    --cpus "$RUNNER_CPUS" --memory "$RUNNER_MEMORY" --memory-swap "$RUNNER_MEMORY" \
    --shm-size 2g \
    --mount type=volume,dst=/var/lib/docker \
    "$image" || echo "The runner container exited with $?." >&2
  sleep 2
done
