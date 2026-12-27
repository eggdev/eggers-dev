import * as Values from '@tools/values';
/**
 * Deploys Eggers.dev to Cloudflare: `deploy.command` in clutch.yaml runs it,
 * and the Deploy workflow runs that after each green push to `main`.
 *
 * 1. It checks that the API Worker holds each secret that
 *    `apps/api/wrangler.jsonc` requires, before anything deploys. With
 *    `MODEL_PROVIDER` `anthropic`, the Claude secrets are required too.
 * 2. It builds the Effect UI web client and Worker (`apps/web`).
 * 3. It deploys the API Worker and its Durable Object from
 *    `apps/api/wrangler.jsonc`. The object runs the migrations when it next
 *    starts, before it takes a request.
 * 4. It deploys the web Worker from `apps/web/wrangler.jsonc`. Its service
 *    binding reaches the `Internal` entrypoint of the API Worker, which is
 *    live by then.
 */

export type Step = {
  readonly command: ReadonlyArray<string>;
  readonly cwd: string;
  readonly env?: Readonly<Record<string, string>>;
};

const apiConfig = 'apps/api/wrangler.jsonc';
const claudeSecrets = ['ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL'];

export function requiredSecrets(config: string): string[] {
  const parsed = Values.fields(Bun.JSONC.parse(config));
  const required = Values.fields(parsed['secrets'])['required'] ?? [];
  if (!Array.isArray(required) || !required.every((item) => typeof item === 'string')) {
    throw new Error('Expected a list of secret names.');
  }
  return Values.fields(parsed['vars'])['MODEL_PROVIDER'] === 'anthropic'
    ? [...claudeSecrets, ...required]
    : required;
}

const secretFormats: Readonly<Record<string, string>> = {
  ACCESS_TEAM_DOMAIN:
    'the team domain from Zero Trust > Settings, as `<team>.cloudflareaccess.com` or `https://<team>.cloudflareaccess.com`',
  ACCESS_AUD: 'the Application Audience (AUD) tag of the application `Eggers.dev studio`',
  ACCESS_OWNER_EMAIL: "the owner's email, the one that the studio application allows",
  X_BEARER_TOKEN: 'the app bearer token of the X API, for the hiring posts on X',
  ANTHROPIC_BASE_URL:
    'the AI Gateway address, `https://gateway.ai.cloudflare.com/v1/<account ID>/eggers-dev/anthropic`',
};

export function secretsProblem(listed: string, required: ReadonlyArray<string>): string | null {
  let names: string[];
  try {
    const parsedData: { name: string }[] = JSON.parse(listed);
    names = parsedData.map((secret) => secret.name);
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

export function deploySteps(dryRun: boolean): Step[] {
  const dry = dryRun ? ['--dry-run'] : [];
  return [
    { command: ['bun', 'run', 'build:web'], cwd: 'apps/web' },
    { command: ['bunx', 'wrangler', 'deploy', ...dry], cwd: 'apps/api' },
    { command: ['bunx', 'wrangler', 'deploy', ...dry], cwd: 'apps/web' },
  ];
}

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
