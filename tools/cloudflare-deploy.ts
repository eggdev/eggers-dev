/**
 * Deploys Eggers.dev to Cloudflare: `deploy.command` in clutch.yaml runs it,
 * and the Deploy workflow runs that after each green push to `main`.
 *
 * 1. It builds the web client as a Worker, with `WEB_DEPLOY=cloudflare`.
 * 2. It deploys the API Worker and its container from `apps/api/wrangler.jsonc`.
 *    The container runs the migrations at start, before it takes a request.
 * 3. It deploys the web Worker from the build. The API goes first, so a new
 *    client never meets an API that lacks its schema.
 *
 * `--dry-run` builds both and uploads nothing: Wrangler bundles each Worker
 * and builds the container image. Wrangler reads `CLOUDFLARE_API_TOKEN` and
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

if (import.meta.main) {
  const dryRun = process.argv.includes('--dry-run');
  process.exitCode = await deploy(deploySteps(dryRun), spawnStep, console.log);
}
