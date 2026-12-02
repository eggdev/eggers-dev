import { expect, test } from 'bun:test';

import { SuggestWording } from '@features/studio/components/coach-parts';
import { projectRecord } from '@repo/bank/contract/bank';
import type { Project } from '@repo/bank/contract/bank';
import { suggestionIdOf, suggestionRecord } from '@repo/bank/contract/suggestions';
import type { WordingSuggestion } from '@repo/bank/contract/suggestions';
import { bankClient } from '@repo/bank/runtime/client';
import { poolState } from '@repo/sync/testing/pool-state';
import { renderLive } from '@repo/sync/testing/render-live';
import { useRecord } from '@repo/sync/ui/sync-provider';
import { act } from 'react';

const at = '2026-12-01T12:00:00.000Z';
const result = 'Tests got faster after we moved them to a remote cache.';
const grounded =
  'The wait for a test fell from 40 minutes to 6 after we moved tests to a remote cache.';

const project: Project = {
  id: 'p1',
  roleId: '',
  name: 'Build cache',
  context: '',
  action: '',
  result,
  learning: '',
  private: false,
  createdAt: at,
  updatedAt: at,
};

const suggestion = (fields: Partial<WordingSuggestion>): WordingSuggestion => ({
  id: suggestionIdOf('result', 'p1'),
  projectId: 'p1',
  recordId: 'p1',
  part: 'result',
  state: 'ready',
  problem: '',
  original: result,
  text: grounded,
  updatedAt: at,
  ...fields,
});

/** The Result as the store holds it, with its suggestion, as the project screen renders it. */
function ResultSuggestion() {
  const stored = useRecord(projectRecord, 'p1');
  const pending = useRecord(suggestionRecord, suggestionIdOf('result', 'p1'));
  return (
    <>
      <output data-testid="result">{stored?.result}</output>
      <SuggestWording
        part="result"
        recordId="p1"
        text={stored?.result ?? ''}
        name="Result"
        suggestion={pending}
        track={() => {}}
      />
    </>
  );
}

const render = (rows: ReadonlyArray<WordingSuggestion>) =>
  renderLive(
    () => <ResultSuggestion />,
    poolState({
      lastSyncId: 1,
      tables: { Project: [project], WordingSuggestion: [...rows] },
      groups: ['org:org-test'],
    }),
    bankClient.localChanges,
    bankClient.contract,
  );

/** Presses the button with this text, as a click on the web does. */
function press(container: HTMLElement, name: string) {
  const found = [...container.querySelectorAll('[role="button"]')].find(
    (element) => element.textContent?.trim() === name,
  );
  if (!(found instanceof HTMLElement)) {
    throw new TypeError(`No button "${name}".`);
  }
  found.click();
}

test('the owner accepts a suggestion, and the Result takes its text at once', async () => {
  // The suggestion passed the server's check; `packages/bank/jobs/suggest-wording.test.ts` proves the check.
  const live = await render([suggestion({})]);
  const field = live.container.querySelector('textarea');
  expect(field?.value).toBe(grounded);
  await act(async () => {
    press(live.container, 'Accept');
    await Promise.resolve();
  });
  expect(live.container.querySelector('[data-testid="result"]')?.textContent).toBe(grounded);
  expect(live.container.querySelector('textarea')).toBeNull();
  await live.unmount();
});

test('a suggestion the server left out shows why and no text, and a stale one does not show', async () => {
  const live = await render([suggestion({ state: 'failed', problem: 'ungrounded', text: '' })]);
  expect(live.container.textContent).toContain(
    'The suggestion added something your project does not say',
  );
  expect(live.container.querySelector('textarea')).toBeNull();
  await live.unmount();
  const stale = await render([suggestion({ original: 'An older Result.' })]);
  expect(stale.container.querySelector('textarea')).toBeNull();
  await stale.unmount();
});
