# CI credentials

Each credential that a workflow reads, what it can reach, and why it is not
OIDC. Change a secret only with the owner. `clutch.yaml` records the
`oidc_ci` decision.

## Secrets and variables

| Name                      | Kind                                | Read by                                                                            | Provider                     | GitHub OIDC                               |
| ------------------------- | ----------------------------------- | ---------------------------------------------------------------------------------- | ---------------------------- | ----------------------------------------- |
| `CLAUDE_CODE_OAUTH_TOKEN` | secret                              | `security.yml`                                                                     | Anthropic, Claude plan       | No. A plan token has no OIDC exchange     |
| `ANTHROPIC_API_KEY`       | secret                              | `security.yml`                                                                     | Anthropic, Claude API        | Yes, through workload identity federation |
| `CLUTCH_APP_PRIVATE_KEY`  | secret in the `release` environment | `release.yml`, `renovate.yml`, `security.yml`, `flake-hunt.yml`, `clutch-sync.yml` | GitHub App, the release bot  | No. The key signs the app's own login     |
| `CLUTCH_APP_ID`           | variable                            | the same workflows                                                                 | GitHub App, the release bot  | Not a secret                              |
| `CLOUDFLARE_API_TOKEN`    | secret                              | `deploy.yml`                                                                       | Cloudflare, the deploy token | No. Wrangler takes an API token only      |
| `CLOUDFLARE_ACCOUNT_ID`   | secret                              | `deploy.yml`                                                                       | Cloudflare                   | Not a credential                          |

The default `github.token` is not in the table. GitHub mints it for each job,
and it ends with the job. Each job's `permissions` block sets its scope.

## Scope of each one

- `CLAUDE_CODE_OAUTH_TOKEN` signs in to the owner's Claude plan, so a job's
  usage counts against that plan. It reaches Claude only, not GitHub. The daily
  security agent reads it.
- `ANTHROPIC_API_KEY` is the alternative for a project that pays for the
  Claude API. A workflow uses whichever of the two is set, and turns itself off
  with a notice when neither is. Clutch sets only the plan token.
- `CLUTCH_APP_PRIVATE_KEY` lets `actions/create-github-app-token` mint an
  installation token for the release bot. That token lasts one hour. Each
  workflow asks only for the permissions that its step uses, such as
  `permission-contents: write`. The
  [release bot setup](#the-release-bot) gives the app Contents,
  Pull requests and Workflows read and write. The daily security agent adds read
  access to the security alerts and write access to advisories. It is on the bypass
  list of the `main` ruleset, so its token can push the release commit.
  Protect this key most. It lives in the `release` environment, which only
  the default branch may deploy to, so a run on any other branch cannot read
  it. See [the release bot](#the-release-bot).

- `CLOUDFLARE_API_TOKEN` deploys both Workers and the Durable Object. Its
  permissions are in [deploy](./deploy.md#the-owners-setup). The Deploy
  workflow runs only on `main`, after a green CI run of a push.

A fork PR gets none of these secrets, so a fork cannot reach any of them. See
[CI](./checks.md#ci).

## Why there is no OIDC

GitHub OIDC replaces a stored secret with a short-lived token from a cloud
provider. CI deploys only to Cloudflare, and Wrangler signs in with an API
token. Cloudflare has no exchange of a GitHub OIDC token for one, so the
deploy token is a stored secret.

- A Claude plan token has no OIDC exchange. The Claude API has one:
  `anthropics/claude-code-action` takes `anthropic_federation_rule_id` and
  `anthropic_organization_id`, and swaps the job's OIDC token for API access.
  That bills the Claude API instead of the plan. The owner chose to keep the
  plan, so `oidc_ci` is waived.
- A GitHub App has no OIDC login. Its private key is the only way to mint its
  installation tokens.

Move to OIDC when CI starts to deploy to a cloud, or when the project switches
to Claude API billing. Then replace the waiver with `oidc_ci: adopted`.

## The `id-token: write` grant

No workflow grants `id-token: write`. The security agent passes `github.token`
to the Claude action, so it never trades the job's OIDC token for a Claude
GitHub App token.

## The release bot

Self-hosted Renovate, the daily security agent and the nightly flake hunt sign
in with a GitHub App token, the release bot, so CI runs on the PRs they open.
A PR from the default token starts no CI. Without the app, these workflows skip
with a notice. Set the bot up once per repository:

1. Create a private GitHub App with no webhook. Give it the repository
   permissions Contents, Pull requests and Workflows, each read and write.
   Renovate needs Workflows to update action pins. See
   [Renovate](./dependencies.md#renovate). The daily security agent needs four
   more. Give it Code scanning alerts, Dependabot alerts and Secret scanning
   alerts, each read only. Give it Repository security advisories, read and
   write.
2. Install the app on the repository.
3. Set the `CLUTCH_APP_ID` repository variable to the app id.
4. Create the `release` environment, which only the default branch may deploy
   to. Replace `<repo>` with `owner/name`, and `main` with the default branch:

   ```sh
   gh api -X PUT repos/<repo>/environments/release \
     -F 'deployment_branch_policy[protected_branches]=false' \
     -F 'deployment_branch_policy[custom_branch_policies]=true'
   gh api -X POST repos/<repo>/environments/release/deployment-branch-policies \
     -f name=main -f type=branch
   ```

5. Generate a private key for the app. Store it as the
   `CLUTCH_APP_PRIVATE_KEY` secret of the `release` environment, never as a
   repository secret:

   ```sh
   gh secret set CLUTCH_APP_PRIVATE_KEY --env release --repo <repo> < <key>.pem
   ```

Each job that mints the bot token names `environment: release`, so only a run
on the default branch can read the key. When a job names an environment that
does not exist, GitHub creates it with no branch rule, so run step 4 in each
repository.
