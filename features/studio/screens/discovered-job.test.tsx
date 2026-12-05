import { expect, test } from 'bun:test';

import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { sourceStatus } from '@features/studio/components/watching-parts';
import { JobScreen } from '@features/studio/screens/job-screen';
import { JobsScreen } from '@features/studio/screens/jobs-screen';
import { WatchingScreen } from '@features/studio/screens/watching-screen';
import { blankSource } from '@repo/jobs/contract/sources';
import { jobsClient } from '@repo/jobs/runtime/client';
import { poolState } from '@repo/sync/testing/pool-state';
import { renderWarm } from '@repo/sync/testing/render-warm';
import type { ReactNode } from 'react';

/** A router that renders each screen and link as its content, as a test needs no navigation. */
const router: StudioRouter = {
  Link: ({ children }) => children,
  navigate: () => {},
  OnLeave: () => null,
  ExternalLink: ({ children }) => children,
  publicPage: '/',
  PlaceScreen: ({ title, children }) => (
    <>
      <h1>{title}</h1>
      {children}
    </>
  ),
};

const at = '2026-12-01T12:00:00.000Z';

/** A job that a source found, with the fields every job has. */
const found = (id: string, foundBy: string, company: string, postingKey: string, url: string) => ({
  id,
  company,
  title: 'Senior Frontend Engineer',
  place: 'Remote',
  posting: 'Own the booking screens.',
  url,
  source: foundBy === 'catalog' ? 'pull' : 'link',
  foundBy,
  postingKey,
  companyId: '',
  stage: 'Found',
  listed: true,
  readState: 'done',
  readProblem: '',
  foundAt: at,
  updatedAt: at,
});

const jobs = [
  found(
    'catalog:1',
    'catalog',
    'Quillfeather',
    'ashby:quillfeather:5f1c',
    'https://jobs.ashbyhq.com/Quillfeather/5f1c',
  ),
  found('hn:1', 'hn', 'Ottermile', 'hn:1001', 'https://news.ycombinator.com/item?id=1001'),
  found('x:1', 'x', 'Poster', 'x:1900', 'https://x.com/poster/status/1900'),
];

const render = (screen: () => ReactNode, tables: Parameters<typeof poolState>[0]['tables']) =>
  renderWarm(
    () => <StudioRouterProvider router={router}>{screen()}</StudioRouterProvider>,
    poolState({ lastSyncId: 1, tables, groups: ['org:org-test'] }),
    jobsClient.localChanges,
    jobsClient.contract,
  );

test('each found job in the list carries the small label of its source', () => {
  const html = render(() => <JobsScreen />, { Job: jobs });
  expect(html).toContain('Browse companies');
  expect(html).toContain('aria-label="Found by Catalog"');
  expect(html).toContain('aria-label="Found by HN"');
  expect(html).toContain('aria-label="Found by X"');
});

test('a catalog job says where it came from and offers to watch its company in one press', () => {
  const html = render(() => <JobScreen id="catalog:1" />, { Job: jobs });
  expect(html).toContain('Found in the board catalog on');
  expect(html).toContain('Watch Quillfeather');
  // Once the company is watched, the job says so instead.
  const watched = render(() => <JobScreen id="catalog:1" />, {
    Job: jobs,
    WatchedCompany: [
      {
        id: 'c1',
        name: 'Quillfeather',
        boardUrl: 'https://jobs.ashbyhq.com/Quillfeather',
        lastReadAt: '',
        lastPostingCount: 0,
        lastKeptCount: 0,
        lastProblem: '',
        createdAt: at,
        updatedAt: at,
      },
    ],
  });
  expect(watched).not.toContain('Watch Quillfeather');
  expect(watched).toContain('You watch Quillfeather.');
  // A Hacker News comment with no board link has no company board to watch.
  expect(render(() => <JobScreen id="hn:1" />, { Job: jobs })).not.toContain('Watch Ottermile');
});

test('the watching screen lists each source with its switch, its last read and its jobs', () => {
  const html = render(() => <WatchingScreen />, {
    Job: jobs,
    JobPreferences: [
      {
        id: 'preferences',
        titleWords: ['frontend engineer'],
        excludedWords: [],
        places: [],
        remote: true,
        leftOut: [],
        updatedAt: at,
      },
    ],
    JobSource: [
      { ...blankSource('catalog'), lastReadAt: at, progress: 1250, total: 5400, updatedAt: at },
      { ...blankSource('x'), available: false, updatedAt: at },
    ],
  });
  expect(html).toContain('Past your watched companies');
  expect(html).toContain('Board catalog');
  expect(html).toContain('1,250 of 5,400 boards read today.');
  expect(html).toContain('Off: the server has no X key.');
  expect(html).toContain('Hacker News “Who is hiring?”');
});

test('a source says what it read, and why it reads nothing', () => {
  const now = Date.parse(at);
  const x = { ...blankSource('x'), lastReadAt: at, day: '2026-12-01', readsToday: 36 };
  expect(sourceStatus(x, 4, true, now).text).toBe(
    `Read ${new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(at))}. 36 of 50 posts read today. 4 jobs in your list.`,
  );
  expect(sourceStatus(x, 4, false, now).text).toBe(
    'Reads nothing until you add title words below.',
  );
  expect(sourceStatus({ ...x, enabled: false }, 1, true, now).text).toBe(
    'Off. The jobs it found stay in your list.',
  );
  expect(sourceStatus({ ...x, problem: 'no-answer' }, 0, true, now)).toMatchObject({
    failed: true,
  });
});
