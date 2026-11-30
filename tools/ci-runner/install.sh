#!/usr/bin/env bash
# Builds the runner image and starts the runner slots as systemd user services.
# Usage: [RUNNER_CPUS=6] [RUNNER_MEMORY=16g] install.sh [slots]. The defaults
# are 2 slots of 6 CPUs and 16 GB. It needs no sudo: Docker access and
# lingering only. Run it from a checkout of main after a change to
# tools/ci-runner/, mise.toml or the lockfile. Docker's layer cache rebuilds
# only what changed. See docs/contributing/setup/ci-runners.md.
set -euo pipefail

slots="${1:-2}"
cpus="${RUNNER_CPUS:-6}"
memory="${RUNNER_MEMORY:-16g}"
here="$(cd "$(dirname "$0")" && pwd)"
home="$HOME/.local/share/eggers-dev-ci"

if ! [[ "$slots" =~ ^[1-9][0-9]*$ ]]; then
  echo "Give the number of slots, such as: install.sh 2" >&2
  exit 1
fi
if [ "$((slots * cpus))" -gt "$(nproc)" ]; then
  echo "$slots slots of $cpus CPUs ask for more than the $(nproc) CPUs of this machine." >&2
fi

previous="$(docker image inspect --format '{{.Id}}' eggers-dev-runner:current 2> /dev/null || true)"
"$here/build.sh" eggers-dev-runner:current
# The image is about 6 GB, so the one it replaces goes. Docker keeps it while a
# slot's container still runs it, or while another tag names it.
if [ -n "$previous" ] && [ "$previous" != "$(docker image inspect --format '{{.Id}}' eggers-dev-runner:current)" ]; then
  docker image rm "$previous" > /dev/null 2>&1 || echo "The previous image stays: a slot or a tag still uses it." >&2
fi
mkdir -p "$home" "$HOME/.config/systemd/user"
install -m 0755 "$here/runner-loop.sh" "$home/runner-loop.sh"
printf 'RUNNER_CPUS=%s\nRUNNER_MEMORY=%s\n' "$cpus" "$memory" > "$home/slot.env"
install -m 0644 "$here/eggers-dev-ci@.service" "$HOME/.config/systemd/user/eggers-dev-ci@.service"
systemctl --user daemon-reload
# A running slot keeps its job. It takes the new image and size with its next job.
for slot in $(seq 1 "$slots"); do
  systemctl --user enable --now "eggers-dev-ci@$slot.service"
done
# A slot above the new count stops at once, with the job it runs.
systemctl --user list-units --all --plain --no-legend 'eggers-dev-ci@*' \
  | awk '{print $1}' | while read -r unit; do
    slot="${unit#eggers-dev-ci@}"
    slot="${slot%.service}"
    if [ "$slot" -gt "$slots" ]; then
      systemctl --user disable --now "$unit"
    fi
  done
# Without lingering, the services stop when the last session ends.
loginctl show-user "$USER" -p Linger | grep -q 'Linger=yes' \
  || echo "Run: loginctl enable-linger $USER, so the runners survive a logout and a reboot." >&2
