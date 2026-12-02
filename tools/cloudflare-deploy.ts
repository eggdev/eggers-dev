/**
 * Deploys Eggers.dev to Cloudflare: `deploy.command` in clutch.yaml runs it,
 * and the Deploy workflow runs that after each green push to `main`.
 *
 * 1. It checks that the API Worker holds each secret that
 *    `apps/api/wrangler.jsonc` requires, before anything deploys. With
 *    `MODEL_PROVIDER` `anthropic`, the Claude secrets are required too. Without
 *    one, the route of the web Worker would take `eggers.dev` over from the
 *    earlier build and serve an API that cannot start.
 * 2. It builds the web client as a Worker, with `WEB_DEPLOY=cloudflare`.
 * 3. It deploys the API Worker and its Durable Object from
 *    `apps/api/wrangler.jsonc`. The object runs the migrations when it next
 *    starts, before it takes a request.
 * 4. It deploys the web Worker from the build. Its service binding reaches
 *    the `Internal` entrypoint of the API Worker, which is live by then.
 *
 * `--dry-run` builds both and uploads nothing: Wrangler bundles each Worker
 * and prints its size. It reads no secret. Wrangler reads `CLOUDFLARE_API_TOKEN` and
 * `CLOUDFLARE_ACCOUNT_ID` from the environment. A failed step stops the run,
 * and its exit code fails the deploy. See docs/contributing/setup/deploy.md.
 */

/** One command of the deploy, in a folder of the repository, with extra variables. */
export type Step = {
  readonly command: ReadonlyArray<string>;
  readonly cwd: string;
  readonly env?: Readonly<Record<string, string>>;
};

/** The web Worker's config, as `one build` writes it. */
const webConfig = 'dist/worker/wrangler.json';

/** The config of the API Worker, which names its required secrets. */
const apiConfig = 'apps/api/wrangler.jsonc';

/** The secrets of the Claude API, which only `MODEL_PROVIDER=anthropic` needs. */
const claudeSecrets = ['ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL'];

/**
 * The secrets that the API Worker requires: `secrets.required` of its config,
 * and the Claude secrets when its `MODEL_PROVIDER` is `anthropic`. Workers AI,
 * the default, needs no secret.
 */
export function requiredSecrets(config: string): Array<string> {
  const parsed = Bun.JSONC.parse(config) as {
    secrets?: { required?: Array<string> };
    vars?: { MODEL_PROVIDER?: string };
  };
  const required = parsed.secrets?.required ?? [];
  return parsed.vars?.MODEL_PROVIDER === 'anthropic' ? [...claudeSecrets, ...required] : required;
}

/** The form of each secret value, for the message of a missing one. */
const secretFormats: Readonly<Record<string, string>> = {
  ACCESS_TEAM_DOMAIN:
    'the team domain from Zero Trust > Settings, as `<team>.cloudflareaccess.com` or `https://<team>.cloudflareaccess.com`',
  ACCESS_AUD: 'the Application Audience (AUD) tag of the application `Eggers.dev studio`',
  ACCESS_OWNER_EMAIL: "the owner's email, the one that the studio application allows",
  X_BEARER_TOKEN: 'the app bearer token of the X API, for the hiring posts on X',
  ANTHROPIC_BASE_URL:
    'the AI Gateway address, `https://gateway.ai.cloudflare.com/v1/<account ID>/eggers-dev/anthropic`',
};

/**
 * The problem with the secrets of the API Worker, from the JSON that
 * `wrangler secret list` prints, or null when it holds each required one.
 */
export function secretsProblem(listed: string, required: ReadonlyArray<string>): string | null {
  let names: Array<string>;
  try {
    names = (JSON.parse(listed) as Array<{ name: string }>).map((secret) => secret.name);
  } catch {
    return `\`wrangler secret list\` printed no JSON list of secrets, so the deploy stopped:\n${listed.slice(0, 500)}`;
  }
  const missing = required.filter((name) => !names.includes(name));
  const formats = missing.flatMap((name) =>
    secretFormats[name] ? [`${name} is ${secretFormats[name]}.`] : [],
  );
  return missing.length === 0
    ? null
    : [
        `The API Worker eggers-dev-api lacks the secrets ${missing.join(', ')}, so nothing deployed. Set each one with \`wrangler secret put\` in apps/api. See docs/contributing/setup/deploy.md#the-owners-setup.`,
        ...formats,
      ].join('\n');
}

/** The steps of a deploy, in order. */
export function deploySteps(dryRun: boolean): Array<Step> {
  const dry = dryRun ? ['--dry-run'] : [];
  return [
    {
      command: ['bun', 'run', 'build:web'],
      cwd: 'apps/app',
      env: { WEB_DEPLOY: 'cloudflare' },
    },
    { command: ['bunx', 'wrangler', 'deploy', ...dry], cwd: 'apps/api' },
    { command: ['bunx', 'wrangler', 'deploy', '--config', webConfig, ...dry], cwd: 'apps/app' },
  ];
}

/** Runs each step in order, and stops at the first that fails. Returns the exit code. */
export async function deploy(
  steps: ReadonlyArray<Step>,
  run: (step: Step) => Promise<number>,
  log: (line: string) => void,
) {
  for (const step of steps) {
    log(`$ (${step.cwd}) ${step.command.join(' ')}`);
    const code = await run(step);
    if (code !== 0) {
      log(
        `The step \`${step.command.join(' ')}\` failed with exit code ${code}. Nothing after it ran.`,
      );
      return code;
    }
  }
  return 0;
}

async function spawnStep(step: Step) {
  const child = Bun.spawn([...step.command], {
    cwd: step.cwd,
    env: { ...process.env, ...step.env },
    stdout: 'inherit',
    stderr: 'inherit',
  });
  return await child.exited;
}

/** Checks the secrets of the API Worker with Wrangler. Returns the exit code. */
async function checkSecrets(log: (line: string) => void) {
  const child = Bun.spawn(['bunx', 'wrangler', 'secret', 'list', '--format', 'json'], {
    cwd: 'apps/api',
    stdout: 'pipe',
    stderr: 'inherit',
  });
  const [listed, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
  const problem =
    code === 0
      ? secretsProblem(listed, requiredSecrets(await Bun.file(apiConfig).text()))
      : `\`wrangler secret list\` failed with exit code ${code}, so nothing deployed.`;
  if (problem) {
    log(problem);
    return 1;
  }
  return 0;
}

if (import.meta.main) {
  const dryRun = process.argv.includes('--dry-run');
  process.exitCode =
    (dryRun ? 0 : await checkSecrets(console.log)) ||
    (await deploy(deploySteps(dryRun), spawnStep, console.log));
}
