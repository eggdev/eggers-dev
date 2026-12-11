#!/usr/bin/env bash
# Starts a Docker daemon for this container only, then runs one job. The
# just-in-time runner config arrives on stdin, so it is in no environment
# variable and no file.
set -euo pipefail

IFS= read -r jitconfig
if [ -z "$jitconfig" ]; then
  echo "No runner config on stdin." >&2
  exit 1
fi

dockerd > /tmp/dockerd.log 2>&1 &
for _ in $(seq 1 60); do
  [ -S /var/run/docker.sock ] && break
  sleep 1
done
if [ ! -S /var/run/docker.sock ]; then
  echo "The container's Docker daemon did not start:" >&2
  tail -n 40 /tmp/dockerd.log >&2
  exit 1
fi

if [ -n "${NX_SELF_HOSTED_REMOTE_CACHE_SERVER:-}" ] && ! curl -fsS --max-time 2 "${NX_SELF_HOSTED_REMOTE_CACHE_SERVER%/}/health" >/dev/null 2>&1; then
  echo "Warning: Nx remote cache unreachable at ${NX_SELF_HOSTED_REMOTE_CACHE_SERVER}; using local cache only." >&2
  unset NX_SELF_HOSTED_REMOTE_CACHE_SERVER NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN
fi

cd /home/runner/actions-runner
exec runuser -u runner --whitelist-environment=NX_SELF_HOSTED_REMOTE_CACHE_SERVER,NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN -- ./run.sh --jitconfig "$jitconfig"
