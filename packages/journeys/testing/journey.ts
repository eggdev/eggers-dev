import { expect } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { accessible } from '@repo/journeys/testing/a11y';
import { ownOrganization } from '@repo/journeys/testing/organization';
import { outcomes } from '@repo/journeys/testing/outcome';
import { records, settled } from '@repo/journeys/testing/pool';
import type { PoolRow } from '@repo/journeys/testing/pool';
import { test } from '@repo/journeys/testing/test';
import { callTool } from '@repo/journeys/testing/tools';
import { snap } from '@repo/journeys/testing/visual';
import type { Device, JourneyData, ServerHead, Step, Target } from '@repo/journeys/types/steps';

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
type Devices = { first: Page; browser: Browser; baseURL?: string };

function locateAny(page: Page, target: Target) {
  if (target.kind === 'button') {
    return page.getByRole('button', { name: target.name });
  }
  if (target.kind === 'heading') {
    const name = { name: target.name };
    return page.getByRole(
      'heading',
      target.level === undefined ? name : { ...name, level: target.level },
    );
  }
  if (target.kind === 'field') {
    if (target.value === undefined) {
      // The whole label, so "Fact 1" never also finds the button "Delete fact 1".
      return page.getByLabel(target.label, { exact: true });
    }
    // The textbox with the label, and the saved value that tells two fields apart.
    return page
      .getByRole('textbox', { name: target.label })
      .and(page.locator(`[value=${JSON.stringify(target.value)}]`));
  }
  return page.getByText(target.text, { exact: true });
}

/**
 * The locator of a target, on one page, as the person sees it. A screen can
 * keep other screens mounted and hidden, such as the other tabs of the
 * studio, so only a visible element counts.
 */
function locate(page: Page, target: Target) {
  return locateAny(page, target).filter({ visible: true });
}

/** A field value of a pool record, as text. */
function valueText(row: PoolRow, field: string): string {
  const value = row[field];
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/** The most records that one answer of a list tool holds. */
const onePage = 200;

/**
 * The values of one field that the server holds for a group, sorted. The
 * runner asks the list tool of the load function, as an agent does.
 */
async function serverValues(
  page: Page,
  step: Extract<Step, { do: 'server-holds' }>,
): Promise<Array<string>> {
  const answer = await callTool(page, step.tool, { id: step.id, limit: onePage });
  const items: Array<unknown> = Array.isArray(answer.items) ? answer.items : [];
  return items
    .map((item) => {
      const value: unknown =
        typeof item === 'object' && item !== null ? Reflect.get(item, step.field) : undefined;
      return typeof value === 'string' ? value : JSON.stringify(value);
    })
    .toSorted();
}

/**
 * The head of the HTML that the server sends for a path, with the cookies of
 * the page. The browser parses the HTML and runs none of its scripts. Only
 * the fields that `expected` names are read. A sitemap parses too: its
 * `<url>` elements become plain elements, so the read counts them.
 */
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
      // A JSON-LD document is an object. `Reflect.get` throws on any other value, and fails the step.
      const data: object | null = json ? JSON.parse(json) : null;
      const entity: object = data ? (Reflect.get(data, 'mainEntity') ?? {}) : {};
      return {
        title: doc.title,
        description: content('meta[name="description"]'),
        robots: content('meta[name="robots"]'),
        canonical: doc.querySelector('link[rel="canonical"]')?.getAttribute('href') ?? null,
        structuredData: data
          ? { type: String(Reflect.get(data, '@type')), name: String(Reflect.get(entity, 'name')) }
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

/** The expected head, with the canonical path as the absolute address on the origin of the page. */
function absoluteHead(expected: ServerHead, url: string): ServerHead {
  return typeof expected.canonical === 'string'
    ? { ...expected, canonical: new URL(expected.canonical, url).href }
    : expected;
}

/**
 * The texts of a step that a body breaks: each one it lacks of `holds`, and
 * each one it holds of `lacks`. Empty when the body matches.
 */
function textProblems(body: string, step: Extract<Step, { do: 'server-text' }>) {
  return [
    ...step.holds.filter((text) => !body.includes(text)).map((text) => `missing: ${text}`),
    ...step.lacks.filter((text) => body.includes(text)).map((text) => `present: ${text}`),
  ];
}

/**
 * The body that the server sends for the path of a step. A path on the API
 * goes to `JOURNEY_API_URL` with the header of the development identity, so
 * it reads the organization of the run, as the server of the public page does.
 */
async function serverBody(
  page: Page,
  step: Extract<Step, { do: 'server-text' }>,
  organization: string,
): Promise<string> {
  if (!step.api) {
    const response = await page.request.get(step.path);
    return response.text();
  }
  const origin = process.env.JOURNEY_API_URL;
  if (!origin) {
    throw new Error(
      'A server-text step on the API needs JOURNEY_API_URL. Run the journey with `bun run journey`, which sets it.',
    );
  }
  const response = await page.request.get(new URL(step.path, origin).href, {
    headers: { 'x-dev-organization-id': organization },
  });
  return response.text();
}

/** A step that acts on one target: a tap, a fill, a choice or a submit. */
type Act = Extract<Step, { do: 'tap' | 'fill' | 'choose' | 'submit' }>;

const acts = new Set<Step['do']>(['tap', 'fill', 'choose', 'submit']);

const isAct = (step: Step): step is Act => acts.has(step.do);

/** Runs a step that acts on one target. */
async function act(page: Page, step: Act): Promise<void> {
  const target = locate(page, step.target);
  if (step.do === 'tap') {
    await target.click();
  } else if (step.do === 'fill') {
    await target.fill(step.text);
  } else if (step.do === 'choose') {
    await target.selectOption({ label: step.option });
  } else {
    await target.press('Enter');
  }
}

/** Runs one step on its page. */
async function runStep(
  step: Step,
  pageOf: (device: Device) => Promise<Page>,
  organization: string,
): Promise<void> {
  const page = await pageOf(step.on ?? 'first');
  if (step.do === 'open') {
    await page.goto(step.path);
  } else if (isAct(step)) {
    await act(page, step);
  } else if (step.do === 'see') {
    await expect(locate(page, step.target)).toBeVisible(
      step.within === undefined ? undefined : { timeout: step.within },
    );
  } else if (step.do === 'gone') {
    await expect(locate(page, step.target)).toHaveCount(0);
  } else if (step.do === 'offline') {
    await page.context().setOffline(step.offline);
  } else if (step.do === 'advance') {
    await page.context().clock.fastForward(step.ms);
  } else if (step.do === 'tool') {
    await callTool(page, step.name, step.input);
  } else if (step.do === 'settled') {
    await settled(page);
  } else if (step.do === 'server-holds') {
    // A write of the device reaches the server a moment later, so the runner asks again until it matches.
    await expect.poll(() => serverValues(page, step)).toEqual([...step.values].toSorted());
  } else if (step.do === 'holds') {
    const rows = await records(page, step.model);
    const values = rows.map((row) => valueText(row, step.field));
    expect(values.toSorted()).toEqual([...step.values].toSorted());
  } else if (step.do === 'shot') {
    await snap(page, step.name, step.style === undefined ? {} : { style: step.style });
  } else if (step.do === 'accessible') {
    await accessible(page, step.name);
  } else if (step.do === 'server-text') {
    await expect
      .poll(async () => textProblems(await serverBody(page, step, organization), step))
      .toEqual([]);
  } else if (step.do === 'server-head') {
    // An edit reaches the server a moment after the device shows it, so the runner reads again until it matches.
    const { url } = await serverHeadOf(page, step.path, step.head);
    await expect
      .poll(async () => {
        const { head } = await serverHeadOf(page, step.path, step.head);
        return head;
      })
      .toEqual(absoluteHead(step.head, url));
  } else {
    await outcomes(page)(step.name, step.expected);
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
  const ownsClock = steps.some((step) => step.do === 'advance');
  if (ownsClock) {
    await first.context().clock.install();
  }
  const organization = await ownOrganization(first.context(), baseURL);
  let second: { close: () => Promise<void>; page: Page } | undefined;
  const pageOf = async (device: Device): Promise<Page> => {
    if (device === 'first') {
      return first;
    }
    if (second === undefined) {
      const context = await browser.newContext();
      if (ownsClock) {
        await context.clock.install();
      }
      await ownOrganization(context, baseURL, organization);
      const page = await context.newPage();
      second = { close: () => context.close(), page };
    }
    return second.page;
  };
  try {
    for (const step of steps) {
      await runStep(step, pageOf, organization);
    }
  } finally {
    await second?.close();
  }
}

/**
 * Declares a journey and returns its data. It registers one Playwright test
 * with the journey test kit, unless `JOURNEY_COMPILE` is `1`.
 */
export function journey(title: string, steps: ReadonlyArray<Step>): JourneyData {
  if (process.env.JOURNEY_COMPILE !== '1') {
    // The test is registered here, so its location is this file. The measures need the journey file, which is the first `.journey.ts` on the stack.
    const stack = new Error('The journey call, for its file.').stack ?? '';
    const file = /(?:file:\/\/)?([^\s()]+\.journey\.ts)/u.exec(stack)?.[1];
    const annotation = file === undefined ? [] : [{ type: 'journey-file', description: file }];
    test(title, { annotation }, async ({ page, browser, baseURL }) => {
      await runSteps(steps, { first: page, browser, baseURL });
    });
  }
  return { title, steps };
}
