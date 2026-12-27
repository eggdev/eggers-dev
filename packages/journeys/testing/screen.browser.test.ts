import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import * as Filmstrip from '@repo/journeys/testing/filmstrip';
import * as Screen from '@repo/journeys/testing/screen';

/**
 * The screen checks in a real Chromium, since the checks read the layout that
 * a browser computes. Each problem has a small page of its own, so the test
 * asserts the sentence of that problem and no other. It needs the Chromium of
 * `playwright install`, so it runs in the `journeys` CI job, not in validate.
 * Run it with `mise exec -- bun test ./packages/journeys/testing/screen.browser.test.ts`.
 */

let browser: Browser;

beforeAll(async () => {
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
});

const defaultViewport = { width: 400, height: 300 };

/** A page of the given window size (default 400 by 300) with the content of `html`. */
async function pageWith(
  html: string,
  viewport = defaultViewport,
): Promise<{ page: Page; close: () => Promise<void> }> {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await page.setContent(`<style>body { margin: 0; }</style>${html}`);
  return { page, close: () => context.close() };
}

test('a page that scrolls sideways gives the sentence of its width', async () => {
  const { page, close } = await pageWith('<div style="width: 2000px; height: 10px"></div>');
  expect(await Screen.screenProblems(page)).toEqual([
    'The page scrolls sideways: its width is 2000 px and the window is 400 px.',
  ]);
  await close();
});

test('a clipped text that is wider than its box gives the sentence of its first 40 characters', async () => {
  const { page, close } = await pageWith(
    '<p style="width: 100px; overflow: hidden; white-space: nowrap">A long sentence that does not fit in the box</p>',
  );
  expect(await Screen.screenProblems(page)).toEqual([
    '<p> "A long sentence that does not fit in the" is wider than its box, and it clips its text.',
  ]);
  await close();
});

test('a visible text past the right edge of the window gives the sentence that names it', async () => {
  const { page, close } = await pageWith(
    '<p style="position: fixed; left: 350px; top: 0; white-space: nowrap">Right side text here</p>',
  );
  expect(await Screen.screenProblems(page)).toEqual([
    '<p> "Right side text here" extends past the right edge of the window.',
  ]);
  await close();
});

test('a clean page, and a clipped text that shows an ellipsis, give no sentence', async () => {
  const { page, close } = await pageWith(
    '<main><h1>Title</h1><p>Short text.</p><p style="width: 100px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">A long sentence that is cut</p></main>',
  );
  expect(await Screen.screenProblems(page)).toEqual([]);
  await close();
});

test('atLargestText sets the root font size to 200% and puts the old value back', async () => {
  const { page, close } = await pageWith('<p id="text">Text</p>');
  const seen = await Screen.atLargestText(page, () =>
    page.evaluate(
      () => getComputedStyle(document.querySelector('#text') ?? document.body).fontSize,
    ),
  );
  expect(seen).toBe('32px');
  expect(await page.evaluate(() => document.documentElement.style.fontSize)).toBe('');
  await close();
});

test('atLargestText puts the old font size back when the run throws', async () => {
  const { page, close } = await pageWith('<p>Text</p>');
  const failure = new Error('The run failed.');
  const result = await Screen.atLargestText(page, () => {
    throw failure;
  })
    .then(() => null)
    .catch((error: unknown) => error);
  expect(result).toBe(failure);
  expect(await page.evaluate(() => document.documentElement.style.fontSize)).toBe('');
  await close();
});

test('auditOptics passes a clean page and reports small targets and horizontal overflow', async () => {
  const clean = await pageWith(
    '<main><button style="width: 120px; height: 48px">Continue</button></main>',
  );
  const cleanResult = await Filmstrip.auditOptics(clean.page);
  expect(cleanResult.findings).toEqual([]);
  await clean.close();

  const crowded = await pageWith(
    '<main style="width: 600px"><button style="width: 24px; height: 24px">Go</button></main>',
  );
  const crowdedResult = await Filmstrip.auditOptics(crowded.page);
  const kinds = new Set(crowdedResult.findings.map((item) => item.kind));
  expect(kinds).toContain('touch-target');
  expect(kinds).toContain('horizontal-overflow');
  await crowded.close();

  const desktop = await pageWith(
    '<main><button style="height: 36px; padding: 0 12px">Save</button></main>',
    { width: 1280, height: 720 },
  );
  const desktopResult = await Filmstrip.auditOptics(desktop.page);
  expect(desktopResult.findings).toEqual([]);
  await desktop.close();

  const desktopOverflow = await pageWith(
    '<main style="width: 1600px"><button style="height: 36px; padding: 0 12px">Save</button></main>',
    { width: 1280, height: 720 },
  );
  const desktopOverflowResult = await Filmstrip.auditOptics(desktopOverflow.page);
  expect(desktopOverflowResult.findings.map((item) => item.kind)).toEqual(['horizontal-overflow']);
  await desktopOverflow.close();

  const expanded = await pageWith(
    `<style>.hit { position: relative; width: 28px; height: 28px; } .hit::after { content: ""; position: absolute; left: 50%; top: 50%; width: 44px; height: 44px; transform: translate(-50%, -50%); }</style>
    <main><button class="hit" aria-label="Help">?</button><label style="display: inline-flex; align-items: center; min-height: 44px; min-width: 44px;"><button role="switch" style="width: 44px; height: 24px">Toggle</button></label></main>`,
  );
  const expandedResult = await Filmstrip.auditOptics(expanded.page);
  expect(expandedResult.findings).toEqual([]);
  await expanded.close();
});

test('screenProblems allows at most 1 visible primary button and ignores hidden or inert ones', async () => {
  const ok = await pageWith(`
    <main>
      <button data-variant="primary" style="height: 36px">Save</button>
      <div style="display: none"><button data-variant="primary">Hidden</button></div>
      <div aria-hidden="true"><button data-variant="primary">Aria hidden</button></div>
      <div inert><button data-variant="primary">Inert</button></div>
    </main>
  `);
  expect(await Screen.screenProblems(ok.page)).toEqual([]);
  await ok.close();

  const two = await pageWith(`
    <main>
      <button data-variant="primary" style="height: 36px">Save</button>
      <button data-variant="primary" style="height: 36px">Publish</button>
    </main>
  `);
  const problems = await Screen.screenProblems(two.page);
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain('2 visible primary buttons');
  await two.close();
});

test('screenProblems flags nested or stacked visible modal dialogs', async () => {
  const single = await pageWith(`
    <main>
      <dialog open style="position: fixed; inset: 20px"><p>Details</p></dialog>
    </main>
  `);
  expect(await Screen.screenProblems(single.page)).toEqual([]);
  await single.close();

  const nested = await pageWith(`
    <main>
      <dialog open style="position: fixed; inset: 10px">
        <div role="dialog" aria-modal="true" style="width: 120px; height: 80px">Confirm</div>
      </dialog>
    </main>
  `);
  const nestedProblems = await Screen.screenProblems(nested.page);
  expect(nestedProblems).toEqual(['A modal dialog is nested inside another open dialog.']);
  await nested.close();

  const popover = await pageWith(`
    <main>
      <dialog open style="position: fixed; inset: 10px">
        <div role="dialog" aria-label="Menu" style="width: 120px; height: 80px">Options</div>
      </dialog>
    </main>
  `);
  expect(await Screen.screenProblems(popover.page)).toEqual([]);
  await popover.close();

  const stacked = await pageWith(`
    <main>
      <div role="dialog" aria-modal="true" style="width: 120px; height: 80px">First</div>
      <div role="alertdialog" style="width: 120px; height: 80px">Second</div>
    </main>
  `);
  const stackedProblems = await Screen.screenProblems(stacked.page);
  expect(stackedProblems).toEqual([
    'The page shows 2 visible modal dialogs at once; dialogs must not stack.',
  ]);
  await stacked.close();
});

test('screenProblems enforces control height parity within a flex-row band while skipping switches, icon-only, links, and small pills', async () => {
  const matched = await pageWith(
    `
    <main style="display: flex; gap: 8px; align-items: center">
      <input type="text" aria-label="Search" style="box-sizing: border-box; height: 36px">
      <select aria-label="Sort" style="box-sizing: border-box; height: 36px"><option>Newest</option></select>
      <button type="button" style="box-sizing: border-box; height: 36px">Go</button>
      <button type="button" role="switch" aria-checked="false" aria-label="Toggle" style="width: 36px; height: 20px"></button>
      <button type="button" aria-label="Help" style="width: 24px; height: 24px"><svg width="14" height="14"></svg></button>
      <button type="button" data-variant="link" style="height: 20px">Learn more</button>
      <button type="button" style="height: 22px; border-radius: 9999px">Tag</button>
    </main>
  `,
    { width: 800, height: 300 },
  );
  expect(await Screen.screenProblems(matched.page)).toEqual([]);
  await matched.close();

  const mismatched = await pageWith(`
    <main style="display: flex; gap: 8px; align-items: center">
      <input type="text" aria-label="Search" style="box-sizing: border-box; height: 36px">
      <button type="button" style="box-sizing: border-box; height: 28px">Filter</button>
    </main>
  `);
  const problems = await Screen.screenProblems(mismatched.page);
  expect(problems).toHaveLength(1);
  expect(problems[0]).toContain('share a row with heights differing by 8 px');
  await mismatched.close();

  const wrapped = await pageWith(
    `
    <main style="display: flex; flex-wrap: wrap; gap: 8px; width: 200px">
      <input type="text" aria-label="Search" style="box-sizing: border-box; width: 180px; height: 36px">
      <button type="button" style="box-sizing: border-box; width: 180px; height: 28px">Next row</button>
    </main>
  `,
    { width: 400, height: 300 },
  );
  expect(await Screen.screenProblems(wrapped.page)).toEqual([]);
  await wrapped.close();
});

test('real tabsIndicator writes --tab-x including scrollLeft at 200% text size', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'tabs-indicator-browser-'));
  symlinkSync(path.resolve('node_modules'), path.join(dir, 'node_modules'));
  const entry = path.join(dir, 'entry.ts');
  const indicatorPath = path.resolve('packages/design-system/ui/web/internal/tabs-indicator.ts');
  writeFileSync(
    entry,
    `
import { Effect, Layer, Schema } from 'effect';
import { UiSchema } from 'effect/ui';
import { BrowserHost, Html } from 'effect/ui/html';
import { tabsIndicator } from ${JSON.stringify(indicatorPath)};

const Message = UiSchema.TaggedEnum({ Select: { value: Schema.String } });
const Demo = Html.component({
  name: 'TabsIndicatorBrowserFixture',
  model: Schema.String,
  message: Message,
}).make({
  init: () => 'story',
  update: { Select: (_, { value }) => value },
  view: (h, active) =>
    h.div
      .attr('id', 'list')
      .attr('role', 'tablist')
      .style({
        display: 'flex',
        gap: '1rem',
        overflowX: 'auto',
        maxWidth: '100%',
        borderLeft: '2px solid transparent',
        padding: '0',
      })
      .onMount(tabsIndicator({ active }))
      .children(
        [
          ['story', 'Story'],
          ['facts', 'Facts and evidence'],
          ['technologies', 'Technologies'],
        ].map(([value, label]) =>
          h.button
            .key(value)
            .attr('type', 'button')
            .attr('role', 'tab')
            .attr('data-value', value)
            .attr('aria-selected', active === value ? 'true' : 'false')
            .style({
              flexShrink: '0',
              whiteSpace: 'nowrap',
              fontSize: '1rem',
              padding: '0.5rem 1rem',
            })
            .on('click', () => Message.Select({ value }))
            .children(label),
        ),
      ),
});
const target = document.querySelector('#root');
if (target) {
  Effect.runFork(Layer.launch(BrowserHost.mount(Demo, {}, target)));
}
`,
  );
  try {
    const built = await Bun.build({ entrypoints: [entry], target: 'browser', format: 'esm' });
    if (!built.success) {
      throw new Error(built.logs.map((log) => log.message).join('\n'));
    }
    const output = built.outputs[0];
    if (!output) {
      throw new Error('Expected a built browser bundle for tabsIndicator.');
    }
    const script = await output.text();
    const { page, close } = await pageWith(
      '<main style="width: 320px"><div id="root"></div></main>',
      { width: 390, height: 844 },
    );
    await page.addScriptTag({ type: 'module', content: script });
    const list = page.locator('#list');
    await list.waitFor();
    await Screen.atLargestText(page, async () => {
      const targetTab = page.getByRole('tab', { name: 'Technologies' });
      const scrolled = await page.evaluate(() => {
        const el = document.querySelector<HTMLElement>('#list');
        if (!el) {
          return 0;
        }
        el.scrollLeft = el.scrollWidth;
        return el.scrollLeft;
      });
      expect(scrolled).toBeGreaterThan(0);
      await targetTab.click();
      const read = await page.evaluate(() => {
        const el = document.querySelector<HTMLElement>('#list');
        const tab = el?.querySelector<HTMLElement>('[data-value="technologies"]');
        if (!el || !tab) {
          return null;
        }
        const listRect = el.getBoundingClientRect();
        const tabRect = tab.getBoundingClientRect();
        return {
          tabX: Number(el.style.getPropertyValue('--tab-x').replace(/px$/u, '')),
          scrollLeft: el.scrollLeft,
          offsetLeft: tab.offsetLeft,
          withoutScroll: tabRect.left - listRect.left - el.clientLeft,
        };
      });
      expect(read).not.toBeNull();
      expect(read?.scrollLeft ?? 0).toBeGreaterThan(0);
      expect(Math.abs((read?.tabX ?? 0) - (read?.offsetLeft ?? 0))).toBeLessThanOrEqual(2);
      expect(read?.tabX ?? 0).toBeGreaterThan(read?.withoutScroll ?? 0);
    });
    await close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('chrome area counts nested navigation once and includes a child that extends beyond its parent', async () => {
  const { page, close } = await pageWith(`
    <header style="width: 400px; height: 60px;">
      <nav style="width: 200px; height: 100px;"></nav>
    </header>
  `);
  try {
    const { metrics } = await Filmstrip.auditOptics(page);
    expect(metrics.chromeAreaRatio).toBeCloseTo((400 * 60 + 200 * 40) / (400 * 300), 4);
  } finally {
    await close();
  }
});

test('filmstrip reports an interaction that rejects while frames are captured', async () => {
  const { page, close } = await pageWith('<p>Before</p>');
  const outputDir = mkdtempSync(path.join(tmpdir(), 'filmstrip-rejection-'));
  try {
    const refusal = new Error('The interaction failed.');
    await expect(
      Filmstrip.captureFilmstrip(page, 'failed', {
        outputDir,
        offsetsMs: [0],
        interaction: () => Promise.reject(refusal),
      }),
    ).rejects.toThrow(refusal.message);
    expect(await Bun.file(path.join(outputDir, 'at-0ms.png')).exists()).toBe(true);
    expect(await Bun.file(path.join(outputDir, 'manifest.json')).exists()).toBe(false);
  } finally {
    await close();
    rmSync(outputDir, { recursive: true, force: true });
  }
});
