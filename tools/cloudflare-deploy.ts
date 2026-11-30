/**
 * Deploys Eggers.dev to Cloudflare: `deploy.command` in clutch.yaml runs it,
 * and the Deploy workflow runs that after each green push to `main`.
 *
 * 1. It checks that the API Worker holds each secret that
 *    `apps/api/wrangler.jsonc` requires, before anything deploys. Without
 *    one, the route of the web Worker would take `eggers.dev` over from the
 *    earlier build and serve an API that cannot start.
 * 2. It builds the web client as a Worker, with `WEB_DEPLOY=cloudflare`.
 * 3. It deploys the API Worker and its container from `apps/api/wrangler.jsonc`.
 *    The container runs the migrations at start, before it takes a request.
 * 4. It deploys the web Worker from the build. The new API Worker is live
 *    first, but the container rollout only starts then, so a new client can
 *    meet the old container for up to a minute.
 *
 * `--dry-run` builds both and uploads nothing: Wrangler bundles each Worker
 * and builds the container image. It reads no secret. Wrangler reads `CLOUDFLARE_API_TOKEN` and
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

/** The secrets that the API Worker requires, from `secrets.required` of its config. */
export function requiredSecrets(config: string): Array<string> {
  const parsed: unknown = Bun.JSONC.parse(config);
  const required =
    typeof parsed === 'object' && parsed !== null
      ? Reflect.get(Reflect.get(parsed, 'secrets') ?? {}, 'required')
      : undefined;
  return Array.isArray(required) ? required.filter((name) => typeof name === 'string') : [];
}

/**
 * The problem with the secrets of the API Worker, from the JSON that
 * `wrangler secret list` prints, or null when it holds each required one.
 */
export function secretsProblem(listed: string, required: ReadonlyArray<string>): string | null {
  let names: Array<string>;
  try {
    const parsed: unknown = JSON.parse(listed);
    names = Array.isArray(parsed)
      ? parsed.map((item: unknown) =>
          typeof item === 'object' && item !== null ? String(Reflect.get(item, 'name')) : '',
        )
      : [];
  } catch {
    return `\`wrangler secret list\` printed no JSON list of secrets, so the deploy stopped:\n${listed.slice(0, 500)}`;
  }
  const missing = required.filter((name) => !names.includes(name));
  return missing.length === 0
    ? null
    : `The API Worker eggers-dev-api lacks the secrets ${missing.join(', ')}, so nothing deployed. Set each one with \`wrangler secret put\` in apps/api. See docs/contributing/setup/deploy.md#the-owners-setup.`;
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
