import { expect, test } from 'bun:test';

import { CompanyOpeningsTable } from '@features/studio/components/company-openings-table';
import type { CompanyOpeningRow } from '@features/studio/components/company-openings-table';
import {
  emptyOpeningFilters,
  matchingOpenings as match,
  openingChoices,
  openingsPage,
  savedOpeningRows,
  trackedOpeningRows,
} from '@features/studio/components/company-openings-table.model';
import type { OpeningFilters } from '@features/studio/components/company-openings-table.model';
import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { jobsClient } from '@repo/jobs/runtime/client';
import { poolState } from '@repo/sync/testing/pool-state';
import { renderLive } from '@repo/sync/testing/render-live';

const opening = (id: string, fields: Partial<CompanyOpeningRow> = {}): CompanyOpeningRow => ({
  id,
  title: `Engineer ${id}`,
  place: 'London',
  department: 'Engineering',
  workplace: 'Remote',
  postedAt: '',
  url: `https://example.com/jobs/${id}`,
  ...fields,
});

const now = Date.parse('2026-12-05T12:00:00Z');
const board = { provider: 'ashby', name: 'Fernwick', eu: false, postingId: '' } as const;
const matchingOpenings = (rows: ReadonlyArray<CompanyOpeningRow>, filters: OpeningFilters) =>
  match(rows, filters, now);

test('saved openings match by board identity or a unique earlier link, including keyless jobs', () => {
  const careers = 'https://example.com/careers';
  const rows = ['1', '2', '3', '4', '5'].map((id) =>
    opening(id, id >= '4' ? { url: careers } : {}),
  );
  const jobs = [
    { id: 'tracked', postingKey: 'ashby:fernwick:1', url: careers },
    { id: 'alias', postingKey: '', url: opening('1').url },
    { id: 'feed', postingKey: 'hn:42', url: opening('2').url },
    { id: 'linked', postingKey: '', url: 'https://jobs.ashbyhq.com/FERNWICK/3?source=studio' },
    { id: 'other-board', postingKey: 'ashby:another:4', url: careers },
    { id: 'generic', postingKey: '', url: careers },
  ].map((job) => ({ ...job, company: '', title: '' }));
  expect(savedOpeningRows('Fernwick', board, rows, jobs).map((row) => row.studioJobId)).toEqual([
    'tracked',
    'feed',
    'linked',
    undefined,
    undefined,
  ]);
});

test('typed and feed jobs keep their existing records through a unique company and title match', () => {
  const rows = [
    opening('senior', { title: 'Senior Front End Engineer' }),
    opening('data', { title: 'Data Engineer' }),
    opening('design', { title: 'Designer' }),
  ];
  const jobs = [
    {
      id: 'typed',
      company: 'Fernwick, Inc.',
      title: 'Sr. Front-end Engineer',
      postingKey: '',
      url: '',
    },
    {
      id: 'feed',
      company: 'FERNWICK',
      title: 'data engineer',
      postingKey: 'hn:42',
      url: 'https://news.ycombinator.com/item?id=42',
    },
    { id: 'other', company: 'Other Company', title: 'Designer', postingKey: '', url: '' },
  ];
  const saved = savedOpeningRows('Fernwick', board, rows, jobs);
  expect(saved.map((row) => row.studioJobId)).toEqual(['typed', 'feed', undefined]);
  expect(saved[2]?.matchByName).toBe(true);
});

test('distinct posting IDs, a previous board link and ambiguous old titles cannot claim a different opening', () => {
  const rows = [
    opening('london', { title: 'Engineer', place: 'London' }),
    opening('paris', { title: 'Engineer', place: 'Paris' }),
    opening('design', { title: 'Designer' }),
    opening('data', { title: 'Data Lead' }),
  ];
  const jobs = [
    { id: 'london-job', title: 'Engineer', postingKey: 'ashby:fernwick:london', url: '' },
    { id: 'old-engineer', title: 'Engineer', postingKey: 'hn:1', url: '' },
    {
      id: 'elsewhere',
      title: 'Designer',
      postingKey: '',
      url: 'https://jobs.ashbyhq.com/fernwick/closed-design',
    },
    { id: 'lead-1', title: 'Data Lead', postingKey: '', url: '' },
    { id: 'lead-2', title: 'Data Lead', postingKey: 'hn:2', url: '' },
  ].map((job) => ({ ...job, company: 'Fernwick' }));
  const saved = savedOpeningRows('Fernwick', board, rows, jobs);
  expect(saved.map((row) => row.studioJobId)).toEqual([
    'london-job',
    undefined,
    undefined,
    undefined,
  ]);
  expect(saved.every((row) => !row.matchByName)).toBe(true);
});

test('listed periods use the publication time and unknown dates have their own filter', () => {
  const rows = [
    opening('recent', { postedAt: '2026-12-01' }),
    opening('older', { postedAt: '2026-11-12' }),
    opening('undated'),
  ];
  expect(
    matchingOpenings(rows, { ...emptyOpeningFilters, listed: 'week' }).map((row) => row.id),
  ).toEqual(['recent']);
  expect(
    matchingOpenings(rows, { ...emptyOpeningFilters, listed: 'month' }).map((row) => row.id),
  ).toEqual(['recent', 'older']);
  expect(
    matchingOpenings(rows, { ...emptyOpeningFilters, listed: 'unknown' }).map((row) => row.id),
  ).toEqual(['undated']);
});

const ids = (rows: ReadonlyArray<CompanyOpeningRow>) => rows.map((row) => row.id);

test('date sorting compares instants across offsets and leaves unknown dates last in both orders', () => {
  const rows = [
    opening('unknown'),
    opening('invalid', { postedAt: 'not a date' }),
    opening('later', { postedAt: '2026-12-01T08:00:00-08:00' }),
    opening('earlier', { postedAt: '2026-12-01T15:00:00Z' }),
    opening('oldest', { postedAt: '2026-11-30' }),
  ];
  expect(ids(matchingOpenings(rows, emptyOpeningFilters))).toEqual([
    'later',
    'earlier',
    'oldest',
    'invalid',
    'unknown',
  ]);
  expect(ids(matchingOpenings(rows, { ...emptyOpeningFilters, order: 'oldest' }))).toEqual([
    'oldest',
    'earlier',
    'later',
    'invalid',
    'unknown',
  ]);
  expect(ids(rows)).toEqual(['unknown', 'invalid', 'later', 'earlier', 'oldest']);
});

test('title sorting has deterministic ties and keyword words combine with structured filters', () => {
  const rows = [
    opening('b', { title: 'Analyst', department: 'Data' }),
    opening('z', { title: 'Engineer', workplace: 'Hybrid' }),
    opening('a', { title: 'Analyst', department: ' Data ' }),
  ];
  expect(ids(matchingOpenings(rows, { ...emptyOpeningFilters, order: 'title' }))).toEqual([
    'a',
    'b',
    'z',
  ]);
  expect(
    ids(
      matchingOpenings(rows, {
        ...emptyOpeningFilters,
        keyword: '  REMOTE london analyst ',
        department: 'Data',
        workplace: 'Remote',
      }),
    ),
  ).toEqual(['a', 'b']);
  expect(matchingOpenings(rows, { ...emptyOpeningFilters, keyword: 'unknown' })).toEqual([]);
  expect(matchingOpenings(rows, { ...emptyOpeningFilters, department: 'Missing' })).toEqual([]);
  expect(openingChoices([...rows, opening('empty', { department: ' ' })], 'department')).toEqual([
    { value: 'Data', label: 'Data' },
    { value: 'Engineering', label: 'Engineering' },
  ]);
});

test('paging bounds large boards, the final partial page, and pages after results shrink', () => {
  const rows = Array.from({ length: 57 }, (_, index) => opening(String(index)));
  expect(openingsPage(rows, 0)).toMatchObject({ start: 1, end: 25, pageCount: 3 });
  expect(ids(openingsPage(rows, 1).rows)).toEqual(rows.slice(25, 50).map((row) => row.id));
  expect(openingsPage(rows, 99)).toMatchObject({ page: 2, start: 51, end: 57 });
  expect(openingsPage(rows.slice(0, 2), 2)).toMatchObject({ page: 0, start: 1, end: 2 });
  expect(openingsPage([], 3)).toMatchObject({ page: 0, pageCount: 1, start: 0, end: 0, rows: [] });
  expect(openingsPage(rows, -1).page).toBe(0);
});

const router: StudioRouter = {
  Link: ({ href, children }) => <a href={href}>{children}</a>,
  ExternalLink: ({ href, className, children }) => (
    <a href={href} className={className} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  navigate: () => {},
  OnLeave: () => null,
  publicPage: '/',
  PlaceScreen: ({ children }) => <div>{children}</div>,
};

const render = (rows: ReadonlyArray<CompanyOpeningRow>) =>
  renderLive(
    () => (
      <StudioRouterProvider router={router}>
        <CompanyOpeningsTable openings={rows} />
      </StudioRouterProvider>
    ),
    poolState({ lastSyncId: 1, tables: {}, groups: ['org:org-test'] }),
    jobsClient.localChanges,
    jobsClient.contract,
  );

function button(container: HTMLElement, name: string): HTMLElement {
  const found = [...container.querySelectorAll('[role="button"]')].find(
    (element) => element.textContent === name,
  );
  if (!(found instanceof HTMLElement)) {
    throw new TypeError(`No button ${name}`);
  }
  return found;
}

function select(container: HTMLElement, suffix: string, value: string) {
  const field = container.querySelector(`select[id$="-${suffix}"]`);
  if (!(field instanceof HTMLSelectElement)) {
    throw new TypeError(`No select ${suffix}`);
  }
  field.value = value;
  field.dispatchEvent(new Event('change', { bubbles: true }));
}

test('table controls page, sort, recover from empty filters, and reset paging on a filter change', async () => {
  const rows = Array.from({ length: 30 }, (_, index) =>
    opening(String(index).padStart(2, '0'), {
      workplace: index === 0 ? 'Hybrid' : 'Remote',
      department: index === 0 ? 'Design' : 'Engineering',
      postedAt: index === 0 ? '2026-12-01' : '',
    }),
  );
  const live = await render(rows);
  try {
    expect(live.container.querySelectorAll('tbody tr')).toHaveLength(25);
    await live.change(() => button(live.container, 'Next page').click());
    expect(live.container.textContent).toContain('26–30 of 30 openings');
    await live.change(() => select(live.container, 'workplace', 'Hybrid'));
    expect(live.container.textContent).toContain('1 opening');
    await live.change(() => select(live.container, 'department', 'Engineering'));
    expect(live.container.textContent).toContain('No openings match these filters.');
    await live.change(() => button(live.container, 'Clear filters').click());
    expect(live.container.querySelectorAll('tbody tr')).toHaveLength(25);
    await live.change(() => select(live.container, 'order', 'oldest'));
    expect(live.container.querySelector('tbody tr')?.textContent).toContain('Engineer 00');
    expect(live.container.querySelector('time')?.getAttribute('datetime')).toBe('2026-12-01');
  } finally {
    await live.unmount();
  }
});

test('one title link per row uses existing external handling or the matching Studio job', async () => {
  const live = await render([
    opening('external'),
    opening('fallback', { studioJobId: 'saved-1', postedAt: 'bad' }),
    opening('no-link', { url: 'not-a-web-address', department: '', workplace: '' }),
  ]);
  try {
    const links = live.container.querySelectorAll('tbody a');
    expect(links).toHaveLength(2);
    expect(links[0]?.getAttribute('href')).toBe('https://example.com/jobs/external');
    expect(links[0]?.getAttribute('rel')).toBe('noopener noreferrer');
    expect(links[1]?.getAttribute('href')).toBe('/studio/jobs/saved-1');
    expect(live.container.querySelectorAll('time')).toHaveLength(0);
    expect(live.container.textContent).toContain('Unknown');
    expect(live.container.querySelectorAll('th[scope="col"]')).toHaveLength(3);
  } finally {
    await live.unmount();
  }
});

test('trackedOpeningRows preserves disclosed pay and renders it on the org detail table', async () => {
  const rows = trackedOpeningRows(
    [
      {
        id: 'tracked-1',
        company: 'Fernwick',
        title: 'Senior Backend Engineer',
        place: 'Remote',
        posting: '',
        url: 'https://example.com/jobs/tracked-1',
        source: 'typed',
        foundBy: '',
        postingKey: '',
        companyId: '',
        stage: 'Saved',
        listed: true,
        readState: 'done',
        readProblem: '',
        foundAt: '2026-12-02T00:00:00Z',
        updatedAt: '2026-12-02T00:00:00Z',
        postedAt: '2026-12-02T00:00:00Z',
        closesAt: '',
        workplace: 'Remote',
        employment: 'Full-time',
        department: 'Engineering',
        pay: '$205k–$245k',
        history: [{ stage: 'Saved', at: '2026-12-02T00:00:00Z' }],
        appliedAt: '',
        appliedVia: '',
        followUpAt: '',
        notes: '',
      },
    ],
    now,
  );
  expect(rows[0]?.pay).toBe('$205k–$245k');
  const live = await render(rows);
  try {
    expect(live.container.textContent).toContain('$205k–$245k');
    expect(live.container.querySelectorAll('th[scope="col"]')).toHaveLength(3);
  } finally {
    await live.unmount();
  }
});
