import { expect, test } from 'bun:test';

import {
  buildSearchIndex,
  filterOf,
  searchWords,
  shownJobs,
} from '@features/studio/components/jobs-list';
import { StudioRouterProvider } from '@features/studio/components/studio-router';
import type { StudioRouter } from '@features/studio/components/studio-router';
import { VirtualJobsList } from '@features/studio/components/virtual-jobs-list';
import { computeWindow, inlineListLimit } from '@features/studio/components/virtual-window';
import type { Job } from '@repo/jobs/contract/jobs';
import { jobsClient } from '@repo/jobs/runtime/client';
import { poolState } from '@repo/sync/testing/pool-state';
import { renderWarm } from '@repo/sync/testing/render-warm';

const at = '2026-12-21T12:00:00.000Z';

const makeJob = (index: number): Job => ({
  id: `job-${index}`,
  company: index % 3 === 0 ? 'Acme Labs' : 'Northwind',
  title: `Staff Engineer ${index}`,
  place: index % 2 === 0 ? 'Remote' : 'New York',
  posting: '',
  url: `https://example.com/jobs/${index}`,
  source: 'pull',
  postingKey: `ashby:test:${index}`,
  companyId: '',
  stage: 'Found',
  listed: true,
  readState: 'done',
  readProblem: '',
  foundAt: at,
  updatedAt: at,
});

const router: StudioRouter = {
  Link: ({ children }) => children,
  navigate: () => {},
  OnLeave: () => null,
  ExternalLink: ({ children }) => children,
  publicPage: '/',
  PlaceScreen: ({ children }) => children,
};

test('computeWindow handles empty, top, middle, bottom, and variable heights', () => {
  expect(
    computeWindow({ ids: [], heights: new Map(), estimate: 48, scrollTop: 0, viewportHeight: 800 }),
  ).toEqual({ start: 0, end: 0, paddingTop: 0, paddingBottom: 0, totalHeight: 0 });

  const ids = Array.from({ length: 500 }, (_, i) => `job-${i}`);
  const top = computeWindow({
    ids,
    heights: new Map(),
    estimate: 50,
    scrollTop: 0,
    viewportHeight: 500,
    overscan: 4,
  });
  expect(top.start).toBe(0);
  expect(top.end).toBe(14);
  expect(top.paddingTop).toBe(0);
  expect(top.paddingBottom).toBe((500 - 14) * 50);
  expect(top.totalHeight).toBe(25_000);

  const heights = new Map([
    ['job-10', 100],
    ['job-11', 100],
  ]);
  const mid = computeWindow({
    ids,
    heights,
    estimate: 50,
    scrollTop: 1000,
    viewportHeight: 400,
    overscan: 2,
  });
  expect(mid.start).toBeGreaterThan(10);
  expect(mid.end).toBeLessThan(35);
  expect(mid.totalHeight).toBe(25_100);
  expect(mid.paddingTop).toBeGreaterThan(0);
  expect(mid.paddingBottom).toBeGreaterThan(0);

  const bottom = computeWindow({
    ids,
    heights: new Map(),
    estimate: 50,
    scrollTop: 24_800,
    viewportHeight: 500,
    overscan: 4,
  });
  expect(bottom.end).toBe(500);
  expect(bottom.paddingBottom).toBe(0);
});

test('VirtualJobsList renders small lists inline and windows large lists to a bounded slice', () => {
  const emptyFits = new Map();
  const small = Array.from({ length: 3 }, (_, i) => makeJob(i));
  const smallHtml = renderWarm(
    () => (
      <StudioRouterProvider router={router}>
        <VirtualJobsList
          scrollKey="small"
          header={null}
          empty={null}
          ariaLabel="Small jobs"
          jobs={small}
          fits={emptyFits}
          now={Date.parse(at)}
        />
      </StudioRouterProvider>
    ),
    poolState({ lastSyncId: 1, tables: { Job: small }, groups: ['org:org-test'] }),
    jobsClient.localChanges,
    jobsClient.contract,
  );
  expect(smallHtml).toContain('Staff Engineer 0');
  expect(smallHtml).toContain('Staff Engineer 2');

  const largeCount = 500;
  const large = Array.from({ length: largeCount }, (_, i) => makeJob(i));
  expect(large.length).toBeGreaterThan(inlineListLimit);
  const largeHtml = renderWarm(
    () => (
      <StudioRouterProvider router={router}>
        <VirtualJobsList
          scrollKey="large"
          header={null}
          empty={null}
          ariaLabel="Large jobs"
          jobs={large}
          fits={emptyFits}
          now={Date.parse(at)}
        />
      </StudioRouterProvider>
    ),
    poolState({ lastSyncId: 1, tables: { Job: large }, groups: ['org:org-test'] }),
    jobsClient.localChanges,
    jobsClient.contract,
  );
  const renderedRows = (largeHtml.match(/role="listitem"/gu) ?? []).length;
  expect(renderedRows).toBeGreaterThan(0);
  expect(renderedRows).toBeLessThan(40);
  expect(largeHtml).toContain('Staff Engineer 0');
  expect(largeHtml).not.toContain('Staff Engineer 499');
});

test('buildSearchIndex matches shownJobs identically for multi-word queries', () => {
  const list = Array.from({ length: 20 }, (_, i) => makeJob(i));
  const index = buildSearchIndex(list);
  const words = searchWords('acme REMOTE 12');
  const expected = shownJobs(list, filterOf('all'), words).map((job) => job.id);
  const actual = shownJobs(list, filterOf('all'), words, undefined, index).map((job) => job.id);
  expect(actual).toEqual(expected);
  expect(actual).toEqual(['job-12']);
});
