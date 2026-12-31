import * as Values from '@tools/values';
/**
 * Deploys Eggers.dev to Cloudflare: `deploy.command` in clutch.yaml runs it,
 * and the Deploy workflow runs that after each green push to `main`.
 *
 * 1. It checks that the API Worker holds each secret that
 *    `apps/api/wrangler.jsonc` requires, before anything deploys. With
 *    `MODEL_PROVIDER` `anthropic`, the Claude secrets are required too.
 * 2. It resolves the exact 40-character Git commit SHA and stamps `BUILD_SHA`
 *    into the Web build and both Workers without leaking secrets.
 * 3. It deploys the API Worker and its Durable Object from
 *    `apps/api/wrangler.jsonc`, then the web Worker from `apps/web/wrangler.jsonc`.
 * 4. It verifies the live deployment fail-closed: exact SHA on both Web
 *    (`/version`) and API (`/public/version`) Workers, public SSR (`200`),
 *    stranger `/studio` Access redirect/denial (`302`/`403`), and
 *    unauthenticated `POST /studio/mcp` (`403`).
 */

export type Step = {
  readonly command: ReadonlyArray<string>;
  readonly cwd: string;
  readonly env?: Readonly<Record<string, string>>;
};

export const defaultDeployUrl = 'https://eggers.dev';
const apiConfig = 'apps/api/wrangler.jsonc';
const claudeSecrets = ['ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL'];
const fullShaPattern = /^[0-9a-f]{40}$/iu;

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

function gitHeadSha(): string {
  const res = Bun.spawnSync(['git', 'rev-parse', 'HEAD'], { stdout: 'pipe', stderr: 'pipe' });
  return res.exitCode === 0 ? res.stdout.toString().trim() : '';
}

/** Resolves the exact 40-character Git commit SHA to stamp and verify, or returns null. */
export function resolveDeploySha(
  env: Readonly<Record<string, string | undefined>> = process.env,
  readGitSha: () => string = gitHeadSha,
): string | null {
  for (const candidate of [
    env['DEPLOY_SHA'],
    env['BUILD_SHA'],
    env['HEAD_SHA'],
    env['GITHUB_SHA'],
    readGitSha(),
  ]) {
    const trimmed = candidate?.trim() ?? '';
    if (fullShaPattern.test(trimmed)) {
      return trimmed.toLowerCase();
    }
  }
  return null;
}

export function deploySteps(dryRun: boolean, sha?: string): Step[] {
  const dry = dryRun ? ['--dry-run'] : [];
  const cleanSha = sha?.trim().toLowerCase();
  const varArgs = cleanSha ? ['--var', `BUILD_SHA:${cleanSha}`] : [];
  const buildEnv = cleanSha ? { env: { BUILD_SHA: cleanSha } } : {};
  return [
    { command: ['bun', 'run', 'build:web'], cwd: 'apps/web', ...buildEnv },
    { command: ['bunx', 'wrangler', 'deploy', ...varArgs, ...dry], cwd: 'apps/api' },
    { command: ['bunx', 'wrangler', 'deploy', ...varArgs, ...dry], cwd: 'apps/web' },
  ];
}

export const defaultWranglerRetryDelaysMs: ReadonlyArray<number> = [5000, 15_000];

export type DeployOptions = {
  readonly retryDelaysMs?: ReadonlyArray<number>;
  readonly sleep?: (ms: number) => Promise<void>;
};

function isWranglerDeployStep(step: Step): boolean {
  return (
    step.command.includes('wrangler') &&
    step.command.includes('deploy') &&
    !step.command.includes('--dry-run')
  );
}

export async function deploy(
  steps: ReadonlyArray<Step>,
  run: (step: Step) => Promise<number>,
  log: (line: string) => void,
  options: DeployOptions = {},
) {
  const retryDelaysMs = options.retryDelaysMs ?? defaultWranglerRetryDelaysMs;
  const sleep = options.sleep ?? ((ms) => Bun.sleep(ms));
  for (const step of steps) {
    const delays = isWranglerDeployStep(step) ? retryDelaysMs : [];
    const maxAttempts = 1 + delays.length;
    let code = 0;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const suffix = attempt > 1 ? ` [attempt ${attempt}/${maxAttempts}]` : '';
      log(`$ (${step.cwd}) ${step.command.join(' ')}${suffix}`);
      code = await run(step);
      if (code === 0) {
        break;
      }
      if (attempt < maxAttempts) {
        const delayMs = delays[attempt - 1] ?? 0;
        log(
          `The step \`${step.command.join(' ')}\` failed with exit code ${code} (attempt ${attempt}/${maxAttempts}); retrying in ${Math.round(delayMs / 1000)}s.`,
        );
        await sleep(delayMs);
      }
    }
    if (code !== 0) {
      log(
        `The step \`${step.command.join(' ')}\` failed with exit code ${code}. Nothing after it ran.`,
      );
      return code;
    }
  }
  return 0;
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export type VerifyDeployOptions = {
  readonly fetchImpl?: FetchLike;
  readonly log?: (line: string) => void;
  readonly waitMs?: number;
  readonly pollMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
};

async function checkExactRevisions(
  baseUrl: string,
  expectedSha: string,
  fetchImpl: FetchLike,
): Promise<string | null> {
  let apiRes: Response;
  let webRes: Response;
  try {
    [apiRes, webRes] = await Promise.all([
      fetchImpl(new URL('/public/version', baseUrl).toString(), {
        redirect: 'manual',
        headers: { accept: 'application/json', 'cache-control': 'no-cache' },
        signal: AbortSignal.timeout(10_000),
      }),
      fetchImpl(new URL('/version', baseUrl).toString(), {
        redirect: 'manual',
        headers: { accept: 'application/json', 'cache-control': 'no-cache' },
        signal: AbortSignal.timeout(10_000),
      }),
    ]);
  } catch (error) {
    return `Version endpoints could not be reached: ${error instanceof Error ? error.message : String(error)}`;
  }
  if (apiRes.status !== 200) {
    return `GET /public/version answered HTTP ${apiRes.status} (expected 200).`;
  }
  if (webRes.status !== 200) {
    return `GET /version answered HTTP ${webRes.status} (expected 200).`;
  }
  let apiBody: unknown;
  let webBody: unknown;
  try {
    [apiBody, webBody] = await Promise.all([apiRes.json(), webRes.json()]);
  } catch {
    return 'Version endpoints did not return valid JSON.';
  }
  const apiRev = Values.fields(apiBody)['revision'];
  const webRev = Values.fields(webBody)['revision'];
  const webApiRev = Values.fields(webBody)['apiRevision'];
  if (apiRev !== expectedSha) {
    return `API Worker /public/version reported ${JSON.stringify(apiRev)}, expected ${expectedSha}.`;
  }
  if (webRev !== expectedSha) {
    return `Web Worker /version reported ${JSON.stringify(webRev)}, expected ${expectedSha}.`;
  }
  if (webApiRev !== expectedSha) {
    return `Web Worker /version reported apiRevision=${JSON.stringify(webApiRev)}, expected ${expectedSha}.`;
  }
  return null;
}

async function probeLiveRoutes(
  baseUrl: string,
  fetchImpl: FetchLike,
): Promise<{ readonly studioStatus: number } | string> {
  let publicRes: Response;
  let studioRes: Response;
  let mcpRes: Response;
  try {
    [publicRes, studioRes, mcpRes] = await Promise.all([
      fetchImpl(new URL('/', baseUrl).toString(), {
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      }),
      fetchImpl(new URL('/studio', baseUrl).toString(), {
        redirect: 'manual',
        signal: AbortSignal.timeout(10_000),
      }),
      fetchImpl(new URL('/studio/mcp', baseUrl).toString(), {
        method: 'POST',
        redirect: 'manual',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
        signal: AbortSignal.timeout(10_000),
      }),
    ]);
  } catch (error) {
    return `while probing routes: ${error instanceof Error ? error.message : String(error)}`;
  }
  const publicHtml = await publicRes.text();
  const contentType = publicRes.headers.get('content-type') ?? '';
  if (publicRes.status !== 200 || !contentType.includes('text/html') || publicHtml.trim() === '') {
    return `GET / returned HTTP ${publicRes.status} (${contentType || 'no content-type'}).`;
  }
  if (studioRes.status !== 302 && studioRes.status !== 403) {
    return `stranger GET /studio returned HTTP ${studioRes.status} (expected 302 or 403 from Cloudflare Access).`;
  }
  if (mcpRes.status !== 403) {
    return `unauthenticated POST /studio/mcp returned HTTP ${mcpRes.status} (expected 403).`;
  }
  return { studioStatus: studioRes.status };
}

/**
 * Verifies live production invariants fail-closed:
 * 1. Exact 40-char SHA on API Worker (`/public/version`) and Web Worker (`/version`).
 * 2. Public home page renders (`GET /` -> 200 HTML).
 * 3. Studio stranger request is denied or redirected by Cloudflare Access (`GET /studio` -> 302 or 403).
 * 4. Unauthenticated MCP request is rejected (`POST /studio/mcp` -> 403).
 */
export async function verifyLiveDeployment(
  rawBaseUrl: string,
  rawExpectedSha: string,
  options: VerifyDeployOptions = {},
): Promise<number> {
  const log = options.log ?? console.log;
  const fetchImpl = options.fetchImpl ?? fetch;
  const waitMs = options.waitMs ?? 45_000;
  const pollMs = options.pollMs ?? 3000;
  const sleep = options.sleep ?? ((ms) => Bun.sleep(ms));

  const expectedSha = rawExpectedSha.trim().toLowerCase();
  if (!fullShaPattern.test(expectedSha)) {
    log(
      `Post-deploy canary failed: expected a 40-character Git SHA, got ${JSON.stringify(rawExpectedSha)}.`,
    );
    return 1;
  }
  const baseUrl = rawBaseUrl.trim();
  if (!URL.canParse(baseUrl)) {
    log(`Post-deploy canary failed: invalid base URL ${JSON.stringify(rawBaseUrl)}.`);
    return 1;
  }

  const deadline = Date.now() + Math.max(0, waitMs);
  let revisionProblem = await checkExactRevisions(baseUrl, expectedSha, fetchImpl);
  while (revisionProblem !== null && Date.now() < deadline) {
    await sleep(Math.min(pollMs, Math.max(1, deadline - Date.now())));
    revisionProblem = await checkExactRevisions(baseUrl, expectedSha, fetchImpl);
  }
  if (revisionProblem !== null) {
    log(`Post-deploy canary failed: ${revisionProblem}`);
    return 1;
  }

  const probed = await probeLiveRoutes(baseUrl, fetchImpl);
  if (typeof probed === 'string') {
    log(`Post-deploy canary failed: ${probed}`);
    return 1;
  }

  log(
    `Verified live deployment at ${baseUrl}: web=${expectedSha}, api=${expectedSha}, GET /=200, GET /studio=${probed.studioStatus}, POST /studio/mcp=403.`,
  );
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
  let listed = '';
  let code = 1;
  const maxAttempts = 1 + defaultWranglerRetryDelaysMs.length;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const child = Bun.spawn(['bunx', 'wrangler', 'secret', 'list', '--format', 'json'], {
      cwd: 'apps/api',
      stdout: 'pipe',
      stderr: 'inherit',
    });
    [listed, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);
    if (code === 0 || attempt === maxAttempts) {
      break;
    }
    const delayMs = defaultWranglerRetryDelaysMs[attempt - 1] ?? 0;
    log(
      `\`wrangler secret list\` failed with exit code ${code} (attempt ${attempt}/${maxAttempts}); retrying in ${Math.round(delayMs / 1000)}s.`,
    );
    await Bun.sleep(delayMs);
  }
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
  const verifyOnly = process.argv.includes('--verify-only');
  const deployUrl = process.env['DEPLOY_URL']?.trim() || defaultDeployUrl;
  const sha = resolveDeploySha();
  if (!sha) {
    console.log(
      'Could not resolve a 40-character Git commit SHA to deploy/verify; stopping fail-closed.',
    );
    process.exitCode = 1;
  } else if (verifyOnly) {
    process.exitCode = await verifyLiveDeployment(deployUrl, sha);
  } else {
    process.exitCode =
      (dryRun ? 0 : await checkSecrets(console.log)) ||
      (await deploy(deploySteps(dryRun, sha), spawnStep, console.log)) ||
      (dryRun ? 0 : await verifyLiveDeployment(deployUrl, sha));
  }
}
