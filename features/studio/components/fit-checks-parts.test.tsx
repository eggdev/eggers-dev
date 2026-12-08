import { expect, test } from 'bun:test';

import { Qualifications } from '@features/studio/components/fit-checks-parts';
import { bankClient } from '@repo/bank/runtime/client';
import type { Fit } from '@repo/jobs/contract/jobs';
import { poolState } from '@repo/sync/testing/pool-state';
import { renderLive } from '@repo/sync/testing/render-live';

const at = '2026-12-01T12:00:00.000Z';
const ratedFit = (fields: Partial<Fit>): Fit => ({
  id: 'j1',
  state: 'rated',
  problem: '',
  score: 7,
  recommendation: 'Apply',
  summary: '',
  strengths: [],
  gaps: [],
  bankVersion: '',
  requestedAt: at,
  ratedAt: at,
  ...fields,
});

const duty = { text: 'Run the payments queue', status: 'found', factIds: [] } as const;
const qualification = { ...duty, kind: 'required', text: 'Queue work' } as const;

/** The heading of the section and the labels of its lists. */
async function shown(rated: Fit) {
  const live = await renderLive(
    () => <Qualifications fit={rated} />,
    poolState({ lastSyncId: 1, tables: {}, groups: ['org:org-test'] }),
    bankClient.localChanges,
    bankClient.contract,
  );
  const heading = live.container.querySelector('[role="heading"]')?.textContent;
  const lists = [...live.container.querySelectorAll('[role="list"]')].map((list) =>
    list.getAttribute('aria-label'),
  );
  await live.unmount();
  return { heading, lists };
}

test('the section is titled by what the rating holds, and the responsibilities list under their own name', async () => {
  expect(await shown(ratedFit({ duties: [duty] }))).toEqual({
    heading: 'Responsibilities',
    lists: ['Responsibilities'],
  });
  expect(await shown(ratedFit({ qualifications: [qualification], duties: [duty] }))).toEqual({
    heading: 'Qualifications and responsibilities',
    lists: ['Required qualifications', 'Responsibilities'],
  });
  // A rating from before the duties reads as it did.
  expect(await shown(ratedFit({ qualifications: [qualification] }))).toEqual({
    heading: 'Qualifications',
    lists: ['Required qualifications'],
  });
});
