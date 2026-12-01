# The image of the self-hosted CI runners. Each container takes one job, then
# exits. build.sh builds it with the repository's pins as build arguments and
# its lockfile and mise.toml in inputs/. See docs/contributing/setup/ci-runners.md.

FROM ubuntu:26.04

ARG RUNNER_VERSION=2.338.2
ARG RUNNER_SHA256=670adb2f268fe21dcbb58b3db0e0aa9d5b3bddfe2c651481336e561ff86de945
ARG YQ_VERSION=v4.54.3
ARG YQ_SHA256=89f69310b61b68d1245065a1241d1fc843f7a36cd6103ffd77ad987613bd1b67
# The mise that jdx/mise-action finds and keeps. The action checks it against
# the signed checksums of its release.
ARG MISE_VERSION=2026.11.12
ARG MISE_SHA256=52f4a75495bde5571d5d0a45b4d9b5227c2c099b92f9be85328569e67b12c553
# From pins.json, through build.sh.
ARG PLAYWRIGHT_VERSION

ENV DEBIAN_FRONTEND=noninteractive

# What the workflows take from GitHub's hosted image: git, curl, jq, yq, gh,
# python3, node and npm, sudo, zstd for actions/cache, and Docker for
# `uses: docker://` steps and the Renovate action.
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates curl git jq unzip zip xz-utils zstd sudo python3 python3-venv \
    build-essential docker.io iptables tini gh nodejs npm \
  && rm -rf /var/lib/apt/lists/*

RUN curl -fsSL -o /usr/local/bin/yq \
    "https://github.com/mikefarah/yq/releases/download/${YQ_VERSION}/yq_linux_arm64" \
  && echo "${YQ_SHA256}  /usr/local/bin/yq" | sha256sum -c - \
  && chmod +x /usr/local/bin/yq

# The Chromium system libraries, so `playwright install --with-deps` has
# nothing left to install.
RUN test -n "$PLAYWRIGHT_VERSION" \
  && npx -y "playwright@${PLAYWRIGHT_VERSION}" install-deps chromium \
  && rm -rf /var/lib/apt/lists/* /root/.npm

# The default font of the screenshots. Fontconfig gives DejaVu Sans for
# `system-ui` and `sans-serif`, which the app's text asks for, and the
# baselines were rendered with it. Without it, the text falls to WenQuanYi Zen
# Hei, a font of Playwright, and each screenshot differs from its baseline.
RUN apt-get update \
  && apt-get install -y --no-install-recommends fonts-dejavu-core fonts-dejavu-mono \
  && rm -rf /var/lib/apt/lists/*

# The runner user may use sudo, as on a hosted image. Sudo reaches only this
# container.
RUN useradd --create-home --shell /bin/bash runner \
  && usermod -aG docker runner \
  && echo 'runner ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/runner \
  && chmod 0440 /etc/sudoers.d/runner

WORKDIR /home/runner/actions-runner
RUN curl -fsSL -o runner.tar.gz \
    "https://github.com/actions/runner/releases/download/v${RUNNER_VERSION}/actions-runner-linux-arm64-${RUNNER_VERSION}.tar.gz" \
  && echo "${RUNNER_SHA256}  runner.tar.gz" | sha256sum -c - \
  && tar xzf runner.tar.gz \
  && rm runner.tar.gz \
  && ./bin/installdependencies.sh \
  && rm -rf /var/lib/apt/lists/* \
  && chown -R runner:runner /home/runner

# Each tool below lands where a job looks for it, owned by the runner user. A
# job whose pin differs installs its own version, as on a hosted machine. The
# file sets no USER: each step that the runner must own runs through runuser.
# Build-time settings only. An ARG is in no job's environment.
ARG AS_RUNNER="runuser -u runner -- env HOME=/home/runner MISE_YES=1"
ARG MISE=/home/runner/.local/share/mise/bin/mise
WORKDIR /home/runner

# mise and the tools of mise.toml, in the directory that jdx/mise-action uses.
RUN $AS_RUNNER sh -euc ' \
  bin=/home/runner/.local/share/mise/bin; release="https://github.com/jdx/mise/releases/download/v$1"; \
  mkdir -p "$bin"; \
  curl -fsSL -o "$bin/mise" "$release/mise-v$1-linux-arm64"; \
  echo "$2  $bin/mise" | sha256sum -c -; \
  chmod +x "$bin/mise"; \
  printf "%s" "$1" > "$bin/mise-version"; \
  curl -fsSL -o "$bin/SHASUMS256-$1.txt" "$release/SHASUMS256.txt"; \
  curl -fsSL -o "$bin/SHASUMS256-$1.txt.minisig" "$release/SHASUMS256.txt.minisig"' \
  sh "$MISE_VERSION" "$MISE_SHA256"
COPY --chown=runner:runner inputs/mise.toml /tmp/inputs/mise.toml
RUN cd /tmp/inputs && $AS_RUNNER sh -euc '"$1" trust mise.toml && "$1" install && "$1" ls --current' sh "$MISE"

# Chromium in ~/.cache/ms-playwright, where `playwright install` finds it.
RUN $AS_RUNNER npx -y "playwright@${PLAYWRIGHT_VERSION}" install chromium \
  && rm -rf /home/runner/.npm

# The download cache of Bun, filled from the lockfile. A job still runs
# `bun install --frozen-lockfile`. It copies what the cache holds and downloads
# the rest. No lifecycle script runs here. Root owns each cached file, so Bun
# copies it: a hard link to a file of an image layer costs a slow copy-up. The
# runner owns each folder, so a job can add what the cache lacks.
COPY inputs/ /tmp/inputs/
RUN set -eu; \
  cache=/home/runner/.bun/install/cache; \
  cd /tmp/inputs; \
  bun="$($AS_RUNNER "$MISE" which bun)"; \
  BUN_INSTALL_CACHE_DIR="$cache" "$bun" install --frozen-lockfile --ignore-scripts; \
  find /home/runner/.bun -type d -exec chown runner:runner {} +; \
  cd /; rm -rf /tmp/inputs

# The pins that the image holds: docker run --rm --entrypoint cat
# eggers-dev-runner:current /etc/eggers-dev-runner/pins.json
COPY pins.json /etc/eggers-dev-runner/pins.json

WORKDIR /home/runner/actions-runner
COPY entrypoint.sh /usr/local/bin/entrypoint.sh
# nosemgrep: dockerfile.security.missing-user-entrypoint.missing-user-entrypoint -- root only starts this container's own Docker daemon. entrypoint.sh runs the job as the runner user.
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/entrypoint.sh"]
