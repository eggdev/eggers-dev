import { afterEach, expect, test } from 'bun:test';

import {
  draftOf,
  keepDraft,
  lastImport,
  noteImport,
} from '@features/studio/components/import-memory';

import { afterSessionEnded } from '@/lib/server';

/**
 * After a session ends, or after a newer build takes the local database, the
 * web loads the page again. It does not start the app again in the old page
 * first: that start would open the old build on a database that is newer, and
 * show for a moment that the app could not start.
 */

const original = Reflect.get(globalThis, 'location');

afterEach(() => {
  Reflect.set(globalThis, 'location', original);
});

test('on the web, the page loads again from its start, and the app does not start again in the old page', () => {
  const assigned: Array<string> = [];
  Reflect.set(globalThis, 'location', { assign: (url: string) => assigned.push(url) });
  let restarts = 0;
  afterSessionEnded(() => {
    restarts += 1;
  });
  expect(assigned).toEqual(['/']);
  expect(restarts).toBe(0);
});

test('when a session ends, the import drafts and the last import report are forgotten', () => {
  const assigned: Array<string> = [];
  Reflect.set(globalThis, 'location', { assign: (url: string) => assigned.push(url) });
  keepDraft('', '{"version": 1}');
  noteImport({
    place: '',
    source: 'old-repo',
    run: { steps: [], sent: new Map(), failed: new Set(), plan: () => [], base: undefined },
    again: '/studio/bank/import',
  });
  afterSessionEnded(() => assigned.push('restart'));
  expect(assigned).toEqual(['/']);
  expect(draftOf('')).toBe('');
  expect(lastImport()).toBeUndefined();
});
