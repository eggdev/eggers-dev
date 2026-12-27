import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import type { Target } from '@repo/journeys/types/steps';

export function locate(page: Page, target: Target) {
  if (target.kind === 'button') {
    return page.getByRole('button', { name: target.name });
  }
  if (target.kind === 'option') {
    return page.getByRole('option', { name: target.name });
  }
  if (target.kind === 'link') {
    return page.getByRole('link', { name: target.name });
  }
  if (target.kind === 'heading') {
    const name = { name: target.name };
    return page.getByRole(
      'heading',
      target.level === undefined ? name : { ...name, level: target.level },
    );
  }
  if (target.kind === 'field') {
    return page.getByLabel(target.label, { exact: true });
  }
  return page.getByText(target.text, { exact: true });
}

export function fieldsWithValue(fields: Locator, value: string) {
  return fields.evaluateAll(
    (nodes, wanted) =>
      nodes.flatMap((node, index) =>
        (node instanceof HTMLInputElement ||
          node instanceof HTMLTextAreaElement ||
          node instanceof HTMLSelectElement) &&
        node.value === wanted
          ? [index]
          : [],
      ),
    value,
  );
}

export async function locateAction(page: Page, target: Target): Promise<Locator> {
  const locator = locate(page, target);
  if (target.kind !== 'field' || target.value === undefined) {
    return locator;
  }
  const { label, value } = target;
  let index = -1;
  await expect
    .poll(
      async () => {
        const matches = await fieldsWithValue(locator, value);
        index = matches[0] ?? -1;
        return matches.length;
      },
      { message: `one field labeled "${label}" with value "${value}"` },
    )
    .toBe(1);
  return locator.nth(index);
}
