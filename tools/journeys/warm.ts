import { chromium } from '@playwright/test';

/**
 * The studio routes whose client graph a warm-up visit compiles. The first
 * browser hit on a cold Vite dev server pays the on-demand compilation of
 * the whole graph, and all device projects start the same journey at once,
 * so each one stalls. One sequential warm-up visit compiles it once, before
 * Playwright starts.
 */
export const warmRoutes = ['/studio', '/studio/bank', '/studio/jobs', '/studio/companies'] as const;

/** How long one route may take to load and render its main landmark. */
const routeTimeoutMs = 120_000;

/** The slice of a Playwright browser the warm-up drives. */
export type WarmCookie = { name: string; value: string; url?: string };
export type WarmLocator = {
  first: () => WarmLocator;
  waitFor: (options?: {
    state?: 'attached' | 'detached' | 'hidden' | 'visible';
    timeout?: number;
  }) => Promise<void>;
};
export type WarmPage = {
  goto: (
    url: string,
    options?: { waitUntil?: 'domcontentloaded'; timeout?: number },
  ) => Promise<unknown>;
  getByRole: (role: 'main') => WarmLocator;
};
export type WarmContext = {
  addCookies: (cookies: ReadonlyArray<WarmCookie>) => Promise<void>;
  newPage: () => Promise<WarmPage>;
};
export type WarmBrowser = {
  newContext: (options?: { ignoreHTTPSErrors?: boolean }) => Promise<WarmContext>;
  close: () => Promise<void>;
};

/** Local dev serves a generated CA, which an isolated browser context does not trust. */
function localDevTls(url: string): boolean {
  return (
    URL.canParse(url) &&
    new URL(url).protocol === 'https:' &&
    new URL(url).hostname.endsWith('.localhost')
  );
}
type Launcher = () => Promise<WarmBrowser>;

/**
 * Loads each warm route once in a headless browser, with a throwaway
 * development organization, and closes the browser. A route that does not
 * load throws, naming the route, so a cold or broken dev server fails here
 * instead of stalling every device project at once.
 */
export async function warmWeb(
  url: string,
  launch: Launcher = () => chromium.launch(),
): Promise<void> {
  const browser = await launch();
  try {
    const context = await browser.newContext({ ignoreHTTPSErrors: localDevTls(url) });
    await context.addCookies([
      { name: 'dev-organization-id', value: `journey-warm-${crypto.randomUUID()}`, url },
    ]);
    const page = await context.newPage();
    for (const route of warmRoutes) {
      try {
        await page.goto(new URL(route, url).href, {
          waitUntil: 'domcontentloaded',
          timeout: routeTimeoutMs,
        });
        await page.getByRole('main').first().waitFor({ state: 'visible', timeout: routeTimeoutMs });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`Warming ${route} on ${url} failed: ${reason}`, { cause: error });
      }
    }
  } finally {
    await browser.close();
  }
}
