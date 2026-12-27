import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { expect } from '@playwright/test';
import type { Browser, BrowserContext, Page, WebSocketRoute } from '@playwright/test';
import { accessible } from '@repo/journeys/testing/a11y';
import * as Inbox from '@repo/journeys/testing/inbox';
import * as Measure from '@repo/journeys/testing/measure';
import * as Motion from '@repo/journeys/testing/motion';
import { ownOrganization } from '@repo/journeys/testing/organization';
import { outcomes } from '@repo/journeys/testing/outcome';
import * as Pool from '@repo/journeys/testing/pool';
import type { PoolRow } from '@repo/journeys/testing/pool';
import * as Targets from '@repo/journeys/testing/target';
import { test } from '@repo/journeys/testing/test';
import * as Visual from '@repo/journeys/testing/visual';
import type { Device, JourneyData, ServerHead, Step } from '@repo/journeys/types/steps';

/**
 * The Playwright runner of a journey in data form. `journey(title, steps)`
 * registers one test, which runs each step on the browser. The first device
 * is the page of the test, and the second device is a browser context of its
 * own in the same organization, made when a step names it. A journey file
 * imports `journey` from here, and `JOURNEY_COMPILE=1` keeps it from
 * registering the test, so the native compiler can read its steps. See
 * docs/contributing/end-to-end-testing.md#data-journeys.
 */

/** The devices of a run: the page of the test, and what the second device needs. */
type Devices = { first: Page; browser: Browser; baseURL?: string; core?: boolean };

/** The locator of a target, on one page. */
/** A field value of a pool record, as text. */
function valueText(row: PoolRow, field: string): string {
  const value = row[field];
  return typeof value === 'string' ? value : JSON.stringify(value);
}

async function serverHeadOf(
  page: Page,
  path: string,
  expected: ServerHead,
): Promise<{ head: ServerHead; url: string }> {
  const response = await page.request.get(path);
  const parsed = await page.evaluate(
    (html) => {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const content = (selector: string) =>
        doc.querySelector(selector)?.getAttribute('content') ?? null;
      const json = doc.querySelector('script[type="application/ld+json"]')?.textContent;
      const data: unknown = json ? JSON.parse(json) : null;
      const record = typeof data === 'object' && data !== null ? data : null;
      const entity =
        record && typeof Reflect.get(record, 'mainEntity') === 'object'
          ? (Reflect.get(record, 'mainEntity') as object | null)
          : null;
      return {
        title: doc.title,
        description: content('meta[name="description"]'),
        robots: content('meta[name="robots"]'),
        canonical: doc.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
        structuredData: record
          ? {
              type: String(Reflect.get(record, '@type')),
              name: entity ? String(Reflect.get(entity, 'name')) : '',
            }
          : null,
        previewTitle: content('meta[property="og:title"]'),
        sitemapPages: doc.querySelectorAll('urlset url').length,
      };
    },
    await response.text(),
  );
  const actual: ServerHead = { status: response.status(), ...parsed };
  const head = Object.fromEntries(
    Object.keys(expected).map((key) => [key, Reflect.get(actual, key)]),
  );
  return { head, url: response.url() };
}

function absoluteHead(expected: ServerHead, url: string): ServerHead {
  return typeof expected.canonical === 'string'
    ? { ...expected, canonical: new URL(expected.canonical, url).href }
    : expected;
}

function textProblems(body: string, step: Extract<Step, { do: 'server-text' }>) {
  return [
    ...step.holds.filter((text) => !body.includes(text)).map((text) => `missing: ${text}`),
    ...step.lacks.filter((text) => body.includes(text)).map((text) => `present: ${text}`),
  ];
}

async function serverBody(
  page: Page,
  step: Extract<Step, { do: 'server-text' }>,
  organization: string | undefined,
): Promise<string> {
  if (!step.api) {
    const response = await page.request.get(step.path);
    return response.text();
  }
  const origin = process.env['JOURNEY_API_URL'];
  if (!origin) {
    throw new Error(
      'A server-text step on the API needs JOURNEY_API_URL. Run the journey with `bun run journey`, which sets it.',
    );
  }
  const response = await page.request.get(new URL(step.path, origin).href, {
    headers: organization ? { 'x-dev-organization-id': organization } : {},
  });
  return response.text();
}

type RunIdentity = { email?: string; origin?: string; inboxUsed?: boolean };

function hasInboxCommand(): boolean {
  const command = JSON.parse(process.env['JOURNEY_INBOX'] ?? '[]') as ReadonlyArray<string>;
  return command.length > 0;
}

type EmailStep = Extract<Step, { do: 'email' | 'inbox-code' | 'inbox-link' }>;

async function runEmail(step: EmailStep, page: Page, identity: RunIdentity, appURL?: string) {
  if (step.do === 'email') {
    identity.origin ??= new URL(appURL ?? page.url()).origin;
    identity.email ??= `journey-${randomUUID()}@${step.domain}`;
    const target = await Targets.locateAction(page, step.target);
    await target.fill(identity.email);
  } else if (step.do === 'inbox-code' || step.do === 'inbox-link') {
    if (!identity.email) {
      throw new Error('Use email() before an inbox step.');
    }
    identity.inboxUsed = true;
    const value = await Inbox.arrived(identity.email, step.do === 'inbox-code' ? 'code' : 'link');
    if (step.do === 'inbox-code') {
      const target = await Targets.locateAction(page, step.target);
      await target.fill(value);
    } else {
      await page.goto(Inbox.appInboxLink(value, identity.origin ?? 'about:blank'));
    }
  }
}

/** Proves a motion step, and keeps its numbers in the measures. */
async function runMotion(step: Extract<Step, { do: 'motion' }>, page: Page) {
  const element = await Targets.locateAction(page, step.target);
  const report = await Motion.expectMotion(page, {
    name: step.name,
    element,
    axis: step.axis,
    ...Motion.pressOf(page, element),
  });
  Measure.recordMotion(page, report);
}

async function runAssertionStep(
  page: Page,
  step: Extract<
    Step,
    {
      do:
        | 'see'
        | 'gone'
        | 'main-ready'
        | 'settled'
        | 'holds'
        | 'shot'
        | 'accessible'
        | 'server-text'
        | 'server-head'
        | 'outcome';
    }
  >,
  organization: string | undefined,
): Promise<void> {
  if (step.do === 'see') {
    const locator = Targets.locate(page, step.target);
    const timeout = step.within === undefined ? undefined : { timeout: step.within };
    if (step.target.kind === 'field' && step.target.value !== undefined) {
      const { label, value } = step.target;
      return expect
        .poll(
          async () => {
            const matches = await Targets.fieldsWithValue(locator, value);
            const visible = await Promise.all(
              matches.map((index) => locator.nth(index).isVisible()),
            );
            return visible.some(Boolean);
          },
          { ...timeout, message: `a visible field labeled "${label}" with value "${value}"` },
        )
        .toBe(true);
    }
    return expect(locator).toBeVisible(timeout);
  }
  if (step.do === 'gone') {
    const locator = Targets.locate(page, step.target);
    if (step.target.kind === 'field' && step.target.value !== undefined) {
      const { label, value } = step.target;
      await expect
        .poll(
          async () => {
            const matches = await Targets.fieldsWithValue(locator, value);
            return matches.length;
          },
          {
            message: `no field labeled "${label}" with value "${value}"`,
          },
        )
        .toBe(0);
    } else {
      await expect(locator).toHaveCount(0);
    }
    return;
  }
  if (step.do === 'main-ready') {
    await expect(
      page.getByRole('main').and(page.locator(':not([aria-busy="true"])')),
    ).toBeVisible();
    return;
  }
  if (step.do === 'settled') {
    await Pool.settled(page);
    return;
  }
  if (step.do === 'holds') {
    const rows = await Pool.records(page, step.model);
    expect(rows.map((row) => valueText(row, step.field)).toSorted()).toEqual(
      [...step.values].toSorted(),
    );
    return;
  }
  if (step.do === 'shot') {
    await Visual.snap(page, step.name, step.style === undefined ? {} : { style: step.style });
    return;
  }
  if (step.do === 'accessible') {
    await accessible(page, step.name);
    return;
  }
  if (step.do === 'server-text') {
    await expect
      .poll(async () => textProblems(await serverBody(page, step, organization), step))
      .toEqual([]);
    return;
  }
  if (step.do === 'server-head') {
    const { url } = await serverHeadOf(page, step.path, step.head);
    await expect
      .poll(async () => {
        const result = await serverHeadOf(page, step.path, step.head);
        return result.head;
      })
      .toEqual(absoluteHead(step.head, url));
    return;
  }
  await outcomes(page)(step.name, step.expected);
}

/** Runs one step on its page. */
async function runStep(
  step: Exclude<Step, EmailStep | Extract<Step, { do: 'motion' }>>,
  pageOf: (device: Device) => Promise<Page>,
  setOffline: (page: Page, value: boolean) => Promise<void>,
  organization: string | undefined,
): Promise<void> {
  const page = await pageOf(step.on ?? 'first');
  if (step.do === 'open') {
    try {
      await page.goto(step.path);
    } catch (error) {
      // The dev server drops a navigation when several journeys hit it at
      // once; one retry lands on a settled server.
      const transient = /ERR_ABORTED|ECONNRESET|ERR_CONNECTION/u.test(String(error));
      if (!transient) {
        throw error;
      }
      await page.goto(step.path);
    }
  } else if (step.do === 'tap') {
    const target = await Targets.locateAction(page, step.target);
    await target.click();
  } else if (step.do === 'fill') {
    const target = await Targets.locateAction(page, step.target);
    await target.fill(step.text);
  } else if (step.do === 'choose') {
    const target = await Targets.locateAction(page, step.target);
    await target.selectOption({ label: step.option });
  } else if (step.do === 'submit') {
    const target = await Targets.locateAction(page, step.target);
    await target.press('Enter');
  } else if (step.do === 'offline') {
    await setOffline(page, step.offline);
  } else if (step.do === 'advance') {
    await page.context().clock.fastForward(step.ms);
  } else {
    await runAssertionStep(page, step, organization);
  }
}

/**
 * Whether a socket is the hot-reload socket of the Vite dev server, which its
 * client opens at `<base>?token=<token>`. When it closes, the client reloads
 * the page as soon as the server answers, and a reload drops each transaction
 * that waits for the server. No device in use has this socket.
 */
const hotReloadSocket = (url: URL) => url.searchParams.size === 1 && url.searchParams.has('token');

/**
 * WebKit leaves existing WebSockets open when setOffline blocks HTTP. Close
 * both transports of each socket of the app. The hot-reload socket stays
 * open, so an offline step never reloads the page.
 */
async function offlineControl(context: BrowserContext) {
  if (context.browser()?.browserType().name() !== 'webkit') {
    return { set: (value: boolean) => context.setOffline(value), close: () => Promise.resolve() };
  }
  let offline = false;
  const sockets = new Set<WebSocketRoute>();
  await context.routeWebSocket(
    (url) => !hotReloadSocket(url),
    async (socket): Promise<void> => {
      if (offline) {
        await socket.close();
        return;
      }
      sockets.add(socket);
      sockets.add(socket.connectToServer());
    },
  );
  const set = async (value: boolean) => {
    offline = value;
    await context.setOffline(value);
    if (value) {
      await Promise.all([...sockets].map((socket) => socket.close()));
      sockets.clear();
    }
  };
  return { set, close: () => set(true) };
}

/**
 * Awaits a teardown close, but never wedges the worker on one that stalls:
 * Playwright owns the browser, so a close that does not finish within the
 * bound is abandoned and the next test still runs. A rejected close is
 * likewise swallowed, since teardown must not mask the steps' result.
 */
export async function closeBounded(closing: Promise<unknown>, timeoutMs = 10_000): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      closing,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('The teardown close took too long.')), timeoutMs);
      }),
    ]);
  } catch {
    // The browser owns the context; leaving it open changes nothing the
    // next test sees, and the steps already reported their own result.
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

/**
 * Runs the steps in order. The second device is made only when a step names
 * it, in the organization of the first device, and it is closed at the end.
 */
export async function runSteps(steps: ReadonlyArray<Step>, devices: Devices): Promise<void> {
  const { first, browser, baseURL } = devices;
  // A journey with a clock step owns the clock of each device, from before the
  // first page loads. Time still passes by itself, and `advance` moves it on.
  // Any other journey runs on real time: its network is real, and a clock that
  // jumps would fire the timers of a retry before the answer can come.
  const networks = new Map<BrowserContext, Awaited<ReturnType<typeof offlineControl>>>();
  const ownsNetwork = steps.some((step) => step.do === 'offline');
  const prepareNetwork = async (context: BrowserContext) => {
    if (ownsNetwork) {
      networks.set(context, await offlineControl(context));
    }
  };
  await prepareNetwork(first.context());
  const ownsClock = steps.some((step) => step.do === 'advance');
  if (ownsClock) {
    await first.context().clock.install();
  }
  const organization = devices.core ? undefined : await ownOrganization(first.context(), baseURL);
  let second: { close: () => Promise<void>; page: Page } | undefined;
  const pageOf = async (device: Device): Promise<Page> => {
    if (device === 'first') {
      return first;
    }
    if (second === undefined) {
      const context = await browser.newContext();
      await prepareNetwork(context);
      if (ownsClock) {
        await context.clock.install();
      }
      if (!devices.core) {
        await ownOrganization(context, baseURL, organization);
      }
      const page = await context.newPage();
      second = { close: () => context.close(), page };
    }
    return second.page;
  };
  const identity: RunIdentity = {};
  try {
    for (const step of steps) {
      if (step.do === 'email' || step.do === 'inbox-code' || step.do === 'inbox-link') {
        await runEmail(step, await pageOf(step.on ?? 'first'), identity, baseURL);
        continue;
      }
      if (step.do === 'motion') {
        await runMotion(step, await pageOf(step.on ?? 'first'));
        continue;
      }
      await runStep(
        step,
        pageOf,
        async (page, value) => {
          const control = networks.get(page.context());
          if (control) {
            await control.set(value);
          }
        },
        organization,
      );
    }
  } finally {
    try {
      await closeBounded(Promise.all([...networks.values()].map((control) => control.close())));
      if (second !== undefined) {
        await closeBounded(second.close());
      }
    } finally {
      if (identity.email && (identity.inboxUsed || hasInboxCommand())) {
        Inbox.cleanInbox(identity.email);
      }
    }
  }
}

/**
 * Declares a journey and returns its data. It registers one Playwright test
 * with the journey test kit, unless `JOURNEY_COMPILE` is `1`.
 */
export function journey(title: string, steps: ReadonlyArray<Step>): JourneyData {
  if (process.env['JOURNEY_COMPILE'] !== '1') {
    // The test is registered here, so its location is this file. The measures need the journey file, which is the first `.journey.ts` on the stack.
    const stack = new Error('The journey call, for its file.').stack ?? '';
    const file = /(?:file:\/\/)?([^\s()]+\.journey\.ts)/u.exec(stack)?.[1];
    const core = file !== undefined && Measure.coreOf(readFileSync(file, 'utf-8')) !== null;
    const annotation = file === undefined ? [] : [{ type: 'journey-file', description: file }];
    test(title, { annotation }, async ({ page, browser, baseURL }) => {
      await runSteps(steps, {
        core,
        first: page,
        browser,
        ...(baseURL === undefined ? {} : { baseURL }),
      });
    });
  }
  return { title, steps };
}
