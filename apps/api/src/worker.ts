import { Container, getContainer } from '@cloudflare/containers';

/**
 * The settings of the API Worker, as `apps/api/wrangler.jsonc` and its secrets
 * name them. The Worker hands each one to the container, so the API reads them
 * with Effect `Config`, as in local development.
 */
type Env = {
  readonly API: DurableObjectNamespace<Api>;
  readonly DATABASE_URL: string;
  readonly ANTHROPIC_API_KEY: string;
  readonly ANTHROPIC_BASE_URL: string;
  readonly SYNC_ORIGINS: string;
  readonly ACCESS_TEAM_DOMAIN: string;
  readonly ACCESS_AUD: string;
  readonly ACCESS_OWNER_EMAIL: string;
};

/**
 * The API in its container: the Bun server of `apps/api/Dockerfile` on port
 * 4000. It sleeps after 10 minutes with no request, and an open sync socket
 * counts as a request. It wakes on the next request, in 1 to 3 seconds. See
 * docs/contributing/decisions/0007-one-platform-runs-the-code.md.
 */
export class Api extends Container<Env> {
  override defaultPort = 4000;
  override sleepAfter = '10m';

  constructor(ctx: ConstructorParameters<typeof Container>[0], env: Env) {
    super(ctx, env);
    this.envVars = {
      DATABASE_URL: env.DATABASE_URL,
      ANTHROPIC_API_KEY: env.ANTHROPIC_API_KEY,
      ANTHROPIC_BASE_URL: env.ANTHROPIC_BASE_URL,
      SYNC_ORIGINS: env.SYNC_ORIGINS,
      ACCESS_TEAM_DOMAIN: env.ACCESS_TEAM_DOMAIN,
      ACCESS_AUD: env.ACCESS_AUD,
      ACCESS_OWNER_EMAIL: env.ACCESS_OWNER_EMAIL,
    };
  }
}

/**
 * One API process serves every request. The sync server keeps each open
 * socket in memory, and the job runner runs on the same process, so one
 * instance is the whole API.
 */
function api(env: Env) {
  return getContainer(env.API);
}

export default {
  /**
   * Each request that the routes of the API Worker match goes to the API, the
   * sync socket included. The Container class reads `cf-container-target-port`
   * to pick the port of the container, so a client may not send it.
   */
  fetch(request, env) {
    const forwarded = new Request(request);
    forwarded.headers.delete('cf-container-target-port');
    return api(env).fetch(forwarded);
  },
  /**
   * The hourly cron wakes the API, so the job runner asks for the jobs of
   * each schedule, such as the daily pull of the job boards, while no one
   * uses the studio. An API that does not answer fails the cron run, so the
   * Worker's logs show it.
   */
  async scheduled(_controller, env) {
    const response = await api(env).fetch(new Request('http://api/health'));
    const body = await response.text();
    if (!response.ok) {
      throw new Error(`The API answered the hourly wake with ${response.status}: ${body}`);
    }
  },
} satisfies ExportedHandler<Env>;
