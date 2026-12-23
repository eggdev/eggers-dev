import type { Page } from '@playwright/test';

/**
 * Layout and UI-hygiene problems that a person sees on a page. A journey reads
 * them with `screenProblems`, and runs them again at the largest text size with
 * `atLargestText`. Each problem is reported as a sentence and fails the journey
 * when present. See
 * https://github.com/eggdev/clutch/blob/main/docs/contributing/end-to-end-testing.md#screen-findings.
 */

/**
 * Each layout or UI-hygiene problem of the page as it is, one sentence each:
 * the document scrolls sideways, an element with text is wider than its box and
 * clips the text, a visible element with text goes past the right edge of the
 * window, more than 1 visible primary filled button appears, modal dialogs nest
 * or stack, or sibling controls on the same flex-row band differ in height by
 * more than 2 px.
 */
function overflowAndClipping(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > root.clientWidth) {
      problems.push(
        `The page scrolls sideways: its width is ${root.scrollWidth} px and the window is ${root.clientWidth} px.`,
      );
    }
    const candidates = [...document.body.querySelectorAll('*')].filter((element) => {
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      const hidden =
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        box.width <= 0 ||
        box.height <= 0;
      const srOnly =
        style.position === 'absolute' &&
        box.width <= 1 &&
        box.height <= 1 &&
        (style.overflow === 'hidden' || style.clipPath.includes('inset'));
      const holdsText = [...element.childNodes].some(
        (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '',
      );
      return !hidden && !srOnly && holdsText;
    });
    for (const element of candidates) {
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      const text = (element.textContent ?? '').replaceAll(/\s+/gu, ' ').trim();
      const label = `<${element.tagName.toLowerCase()}> "${text.slice(0, 40)}"`;
      const clips = ['hidden', 'clip'].includes(style.overflowX);
      if (
        clips &&
        element.clientWidth > 0 &&
        element.scrollWidth > element.clientWidth + 1 &&
        style.textOverflow !== 'ellipsis'
      ) {
        problems.push(`${label} is wider than its box, and it clips its text.`);
      }
      let scrollsX = false;
      for (let parent = element.parentElement; parent !== null; parent = parent.parentElement) {
        if (['auto', 'scroll'].includes(getComputedStyle(parent).overflowX)) {
          scrollsX = true;
          break;
        }
      }
      if (box.right > window.innerWidth && !scrollsX) {
        problems.push(`${label} extends past the right edge of the window.`);
      }
    }
    return problems;
  });
}

function primaryAndDialogProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const { body } = document;
    const visibleOf = (selector: string) =>
      [...body.querySelectorAll(selector)].filter((element) => {
        if (element.closest('[inert], [aria-hidden="true"]')) {
          return false;
        }
        const box = element.getBoundingClientRect();
        if (box.width <= 0 || box.height <= 0) {
          return false;
        }
        for (let cur: Element | null = element; cur !== null; cur = cur.parentElement) {
          const style = getComputedStyle(cur);
          if (
            style.display === 'none' ||
            style.visibility === 'hidden' ||
            Number(style.opacity) === 0
          ) {
            return false;
          }
        }
        return true;
      });

    const primaryButtons = visibleOf('[data-variant="primary"]');
    if (primaryButtons.length > 1) {
      const names = primaryButtons
        .slice(0, 4)
        .map((element) => {
          const text =
            element.getAttribute('aria-label') ??
            (element.textContent ?? '').replaceAll(/\s+/gu, ' ').trim();
          return `<${element.tagName.toLowerCase()}> "${text.slice(0, 40)}"`;
        })
        .join(', ');
      problems.push(
        `The page shows ${primaryButtons.length} visible primary buttons (${names}); at most 1 is allowed.`,
      );
    }

    const dialogs = visibleOf(
      'dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"]',
    );
    const nested = dialogs.some((outer) =>
      dialogs.some((inner) => outer !== inner && outer.contains(inner)),
    );
    if (nested) {
      problems.push('A modal dialog is nested inside another open dialog.');
    } else if (dialogs.length > 1) {
      problems.push(
        `The page shows ${dialogs.length} visible modal dialogs at once; dialogs must not stack.`,
      );
    }
    return problems;
  });
}

function controlHeightParityProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const problems: string[] = [];
    const selector =
      'input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"]), select, button';
    const excludedRoles = new Set(['switch', 'checkbox', 'radio', 'link']);

    const parityControl = (element: Element): boolean => {
      if (!element.matches(selector) || element.closest('[inert], [aria-hidden="true"]')) {
        return false;
      }
      const box = element.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) {
        return false;
      }
      for (let cur: Element | null = element; cur !== null; cur = cur.parentElement) {
        const style = getComputedStyle(cur);
        if (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          Number(style.opacity) === 0
        ) {
          return false;
        }
      }
      const role = element.getAttribute('role');
      if (role !== null && excludedRoles.has(role)) {
        return false;
      }
      if (element instanceof HTMLElement && element.dataset['variant'] === 'link') {
        return false;
      }
      if (element.tagName === 'BUTTON' && (element.textContent ?? '').trim() === '') {
        return false;
      }
      const firstRadius = getComputedStyle(element).borderTopLeftRadius.split(' ')[0] ?? '';
      const radius = Number(firstRadius.replace(/px$/u, '')) || 0;
      return !(box.height <= 28 && radius >= box.height / 2);
    };

    const parents = new Set<Element>();
    for (const control of document.body.querySelectorAll(selector)) {
      if (control.parentElement !== null) {
        parents.add(control.parentElement);
      }
    }

    for (const parent of parents) {
      const parentStyle = getComputedStyle(parent);
      const isFlexRow =
        (parentStyle.display === 'flex' || parentStyle.display === 'inline-flex') &&
        (parentStyle.flexDirection === 'row' || parentStyle.flexDirection === 'row-reverse');
      if (!isFlexRow) {
        continue;
      }
      const siblings = [...parent.children]
        .filter((child) => parityControl(child))
        .map((el) => ({ el, box: el.getBoundingClientRect() }));
      const pair = siblings
        .flatMap((a, i) => siblings.slice(i + 1).map((b) => ({ a, b })))
        .find(({ a, b }) => {
          const sameBand = a.box.top < b.box.bottom && b.box.top < a.box.bottom;
          return sameBand && Math.abs(a.box.height - b.box.height) > 2;
        });
      if (pair !== undefined) {
        const [first, second] = [pair.a, pair.b].map(({ el, box }) => {
          const text =
            el.getAttribute('aria-label') ?? (el.textContent ?? '').replaceAll(/\s+/gu, ' ').trim();
          return `<${el.tagName.toLowerCase()}> "${text.slice(0, 40)}" (${Math.round(box.height)} px)`;
        });
        const diff = Math.round(Math.abs(pair.a.box.height - pair.b.box.height));
        problems.push(
          `Sibling controls ${first} and ${second} share a row with heights differing by ${diff} px.`,
        );
      }
    }

    return problems;
  });
}

export async function screenProblems(page: Page): Promise<string[]> {
  const [layout, buttonsAndDialogs, parity] = await Promise.all([
    overflowAndClipping(page),
    primaryAndDialogProblems(page),
    controlHeightParityProblems(page),
  ]);
  return [...layout, ...buttonsAndDialogs, ...parity];
}

/**
 * Runs `run` with the root font size at 200%, which is what a person with the
 * largest text setting sees, since the app sizes its text in `rem`. The old
 * size comes back when `run` throws too.
 */
export async function atLargestText<T>(page: Page, run: () => Promise<T>): Promise<T> {
  const previous = await page.evaluate(() => document.documentElement.style.fontSize);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '200%';
  });
  try {
    return await run();
  } finally {
    await page.evaluate((size: string) => {
      document.documentElement.style.fontSize = size;
    }, previous);
  }
}
