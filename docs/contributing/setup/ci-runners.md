# CI runners

The Linux jobs of the workflows run on GitHub's hosted machines or on
self-hosted runners. One repository variable picks the machine for every Linux
job.

GitHub starts no hosted job for this account since 2026-11-20, for billing. A
self-hosted job still starts. So the Linux jobs run on the CI machine.

GitHub Actions is off in the repository settings. While it is off, Local CI
runs the PR checks. See [Local CI](#local-ci). The runners below are ready for
the day the owner turns Actions on.

## Pick the machine

Each Linux job has this `runs-on`:

```yaml
runs-on: ${{ fromJSON(vars.LINUX_RUNNER || '"ubuntu-26.04"') }}
```

| `LINUX_RUNNER`                                    | Where the Linux jobs run       |
| ------------------------------------------------- | ------------------------------ |
| Not set                                           | GitHub's hosted `ubuntu-26.04` |
| `["self-hosted","linux","ARM64","eggers-dev-ci"]` | The self-hosted runners below  |

Use the self-hosted runners:

```sh
gh variable set LINUX_RUNNER --repo eggdev/eggers-dev \
  --body '["self-hosted","linux","ARM64","eggers-dev-ci"]'
```

Go back to hosted machines in one step:

```sh
gh variable delete LINUX_RUNNER --repo eggdev/eggers-dev
```

A `pull_request` or `push` run reads the workflow file of its commit. A
`workflow_run`, `schedule` or `workflow_dispatch` run reads the file of `main`.
The job names stay the same, so each status keeps its name.

[`.github/actionlint.yaml`](../../../.github/actionlint.yaml) lists the
`eggers-dev-ci` label, so actionlint accepts it.

### Jobs that stay elsewhere

- The `native-ios` job of CI runs on GitHub's hosted `macos-15`. No Mac runner
  takes the `eggers-dev-ci` label.
- The `native-android` job starts an x86_64 emulator with KVM. That cannot run
  on these ARM64 runners.
- `native-android` runs only when a native app declares `android.package`. No
  app declares it yet, so CI skips the job.
- The deploy workflow uses the same `runs-on`. Its job bundles both Workers
  with Wrangler, and builds no image. See
  [deploy](./deploy.md#how-a-deploy-ships).

### Local CI

Local CI is a service on the CI machine. Its source lives in the Clutch
repository (`eggdev/clutch`), not here, and the machine runs its installed
binary. It
runs the `validate`, `commits`, `secrets` and `journeys` jobs of each open PR
with `act`. It posts each result as a commit status with the job's name.

- Its block for this repository is in `~/.config/local-ci/config.yaml`.
- GitHub runs static analysis separately. On this public repository, the
  JavaScript and TypeScript, Python and Actions scans run in parallel on
  GitHub-hosted runners. Separate databases let CodeQL reuse a compatible
  default-branch cache for the languages that support it. A cold scan still
  covers all three languages. The `sast` check requires all selected scans.
  The Semgrep fallback runs once, without the CodeQL jobs.
- Workflows that start on `workflow_run`, `schedule` or `push` do not run. So
  release and deploy wait for Actions.

Local CI gives a job only the `vars` of its config, so leave `LINUX_RUNNER` out
of them. The expression then gives `ubuntu-26.04`, a label that Local CI runs.

Read the service log with `journalctl --user -u local-ci`. Run a check again
with `~/.local/share/local-ci/local-ci rerun eggdev/eggers-dev#<number> [job]`.

## The runners

[`tools/ci-runner/`](../../../tools/ci-runner/) holds the runner image and the
scripts. Each runner slot is a systemd user unit on the CI machine.

- A slot asks GitHub for a just-in-time runner config, then starts one
  container from the image.
- The container takes one job, then exits. The slot removes the container and
  its Docker volume, then starts a new one.
- So each job starts from a clean file system. No file of one job reaches the
  next job.
- The container mounts no host directory. A job sees no checkout, no
  `.env.local` and no other agent's dev stack.
- Each container has its own network namespace. A port that a job opens never
  meets the machine's own servers.
- Each container runs its own Docker daemon. It runs each `uses: docker://`
  step, such as the Semgrep scan.
- A job never reaches the host's Docker daemon or its containers.
- The image holds what the workflows take from the hosted image: `git`, `jq`,
  `yq`, `gh`, `python3`, `node`, `npm`, `zstd`, `sudo` and Docker.
- `sudo` reaches only the container.

| Name           | Value                                             |
| -------------- | ------------------------------------------------- |
| Systemd unit   | `eggers-dev-ci@N.service`                         |
| Container      | `eggers-dev-ci-N`                                 |
| Image          | `eggers-dev-runner:current`                       |
| Labels         | `["self-hosted","linux","ARM64","eggers-dev-ci"]` |
| Repository     | `eggdev/eggers-dev`, through `RUNNER_REPO`        |
| Runner on host | `eggers-dev-ci-<host>-N-<time>`                   |

The runner version is a pin with its checksum in the `Dockerfile`. GitHub
refuses a runner that is too old. Move the pin to the latest
[runner release](https://github.com/actions/runner/releases) when GitHub
refuses it.

## Slots and the shared machine

The CI machine is Linux on ARM64, with 20 cores and 121 GB of memory. It also
runs the runners of the neighborhood repository.

| Repository     | Slots | CPUs each | Memory each | CPUs in all | Memory in all |
| -------------- | ----- | --------- | ----------- | ----------- | ------------- |
| `neighborhood` | 3     | 6         | 16 GB       | 18          | 48 GB         |
| `eggers-dev`   | 2     | 6         | 16 GB       | 12          | 32 GB         |
| Both           | 5     |           |             | 30          | 80 GB         |

A CPU count is a limit, not a reservation. So the five slots share the 20 cores,
and a busy hour runs slower, not wrong.

The two repositories ask for 30 CPUs when every slot is busy. Neighborhood ran
six slots of 6 CPUs once, and the load reached 85.

Before you add a slot, count the slots of both repositories. Keep the CPUs in
all near the 20 cores, or make each slot smaller:

```sh
RUNNER_CPUS=4 RUNNER_MEMORY=12g tools/ci-runner/install.sh 3
```

The units, containers, images and runner names of the two repositories differ.
Neither install touches the other's slots.

## What the image holds

Each job starts in a fresh container, so the image holds the tools that every
job would download. [`build.sh`](../../../tools/ci-runner/build.sh) reads each
version from the file that pins it:

| What                              | Pinned in                       | Where a job finds it                                |
| --------------------------------- | ------------------------------- | --------------------------------------------------- |
| mise and the tools of `mise.toml` | `mise.toml`, `Dockerfile`       | `~/.local/share/mise`, which `jdx/mise-action` uses |
| Chromium and its system libraries | `playwright-core` in `bun.lock` | `~/.cache/ms-playwright`                            |
| The DejaVu fonts                  | `Dockerfile`, by package name   | Fontconfig, as the default font of a screenshot     |
| The download cache of Bun         | `bun.lock`                      | `~/.bun/install/cache`                              |

[`pins.json`](../../../tools/ci-runner/pins.json) records each version but the
lockfile. `build.sh` passes it to the build, and the image keeps a copy in
`/etc/eggers-dev-runner/pins.json`.

A job uses the image like this:

- `jdx/mise-action` finds every tool installed. On a self-hosted runner it
  skips its GitHub cache.
- `playwright install --with-deps chromium` finds Chromium and its libraries
  in place, so it downloads no browser.
- `bun install --frozen-lockfile` still runs in each job. It copies the cached
  packages and downloads only what the cache lacks.

The Semgrep image is not in the runner image. The job's own Docker daemon
pulls it.

Root owns each cached Bun file, so Bun copies it. A hard link to a file of an
image layer forces a slow copy of that file.

The image is read-only to a job, and a job writes only to its own container. No
cache passes from one job to the next.

The image is the renderer of the [screenshots](./verification.md#screenshots).
The app's text asks for `system-ui`, and Fontconfig gives DejaVu Sans for it.
The baselines were rendered with that font. Without it, the text falls to a
font of Playwright, and each screenshot differs from its baseline by 1% to 3%
of its pixels.

The resolver of the container has no answer for a name under `localhost`, such
as `api.eggers-dev.localhost`. A hosted machine answers, because it runs
systemd-resolved. The journeys need no answer: see
[names under localhost](./local-development.md#names-under-localhost).

### Drift

A pin in the repository can move ahead of the image. The job still passes,
because each step installs the pinned version itself. It runs slower until the
next rebuild.

`pins.test.ts` runs in validate. It fails when `pins.json` differs from
`mise.toml` or `bun.lock`. Write it again with
`bun tools/ci-runner/pins.ts --write`.

The Clutch CLI pin of `mise.toml` is `latest`. So the image holds the Clutch
release of its build day, and a job installs a newer one.

### When to rebuild

Run `install.sh` from a checkout of `main` after a merge that changes any of
these:

- `tools/ci-runner/`, `pins.json` included.
- `mise.toml`, `bun.lock` or a `package.json`, to refresh the tools and the
  package cache.

Docker's layer cache rebuilds only the layers that a changed input reaches. A
change to `bun.lock` rebuilds only the package cache.

## Install and update

Install or update the slots on the CI machine. The script builds the image with
`build.sh` and needs no `sudo`:

```sh
tools/ci-runner/install.sh 2
```

`RUNNER_CPUS` and `RUNNER_MEMORY` set the size of each slot. The defaults are 2
slots of 6 CPUs and 16 GB.

A running slot finishes its job, then takes the image and size of the last
install. A slot above the count stops at once, with the job that it runs. The
script removes the image that it replaced, unless a slot still runs it.

`tools/ci-runner/build.sh eggers-dev-runner:test` builds the image under
another tag, and changes no slot.

The slots call GitHub with the `gh` sign-in of the user that runs them. That
sign-in needs the admin role on the repository.

Lingering keeps the units running after a logout and a reboot. `install.sh`
prints the command when lingering is off:

```sh
loginctl enable-linger "$USER"
```

## Logs and control

Each command below runs on the CI machine:

| Task                       | Command                                                                 |
| -------------------------- | ----------------------------------------------------------------------- |
| Show the slots             | `systemctl --user list-units 'eggers-dev-ci@*'`                         |
| Read a slot's log          | `journalctl --user -u eggers-dev-ci@1 -f`                               |
| Show the running jobs      | `docker ps --filter name=eggers-dev-ci-`                                |
| Stop every slot            | `systemctl --user stop 'eggers-dev-ci@*'`                               |
| Start every slot           | `systemctl --user start eggers-dev-ci@{1..2}`                           |
| Remove every slot          | `systemctl --user disable --now 'eggers-dev-ci@*'`                      |
| List the runners on GitHub | `gh api repos/eggdev/eggers-dev/actions/runners --jq '.runners[].name'` |

A stopped slot removes its container. GitHub removes a just-in-time runner
after its job. The slot deletes its own offline runners before it starts a new
one.

## Exposure

A self-hosted runner runs the code of a branch on this machine, with the
secrets that the job names.

- `pull_request` and `push` jobs run the code of the branch.
- The repository is public. Only the owner, agents and bots push branches.
  GitHub gives no secrets to a fork's pull request.
- A fork's pull request would run its own code on this machine. So the owner
  approves every outside contributor's run before it starts. Set the policy
  before the first slot starts, and keep it set:

  ```sh
  gh api -X PUT repos/eggdev/eggers-dev/actions/permissions/fork-pr-contributor-approval \
    -f approval_policy=all_external_contributors
  ```

- Never approve a fork's run on these runners. Close the pull request instead.
- A Renovate pull request runs `bun install` in CI. A dependency's install
  script runs in the job's container.
- Release and the merge jobs run only from `main`. They use the same runners,
  each in a fresh container.
- A container is `--privileged`, so it can run Docker. A job that sets out to
  break out of its container can reach the host.
- A container stops a mistake, not a planned attack.
- A job's secrets live only in its container, and the container goes away
  after the job.
