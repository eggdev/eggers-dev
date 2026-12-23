import { expect, test } from 'bun:test';

import * as JobsList from '@features/studio/model/jobs-list';

const now = Date.parse('2026-11-21T12:00:00.000Z');
const hoursAgo = (hours: number) => new Date(now - hours * 60 * 60 * 1000).toISOString();

test('the age of a posting stays short at any age, and a job with no posting time has none', () => {
  expect(JobsList.postedLabel(hoursAgo(0), now)).toBe('Posted just now');
  expect(JobsList.postedLabel(hoursAgo(0.5), now)).toBe('Posted 30m ago');
  expect(JobsList.postedLabel(hoursAgo(5), now)).toBe('Posted 5h ago');
  expect(JobsList.postedLabel(hoursAgo(24 * 3), now)).toBe('Posted 3d ago');
  expect(JobsList.postedLabel(hoursAgo(24 * 90), now)).toBe('Posted 3mo ago');
  expect(JobsList.postedLabel(hoursAgo(24 * 800), now)).toBe('Posted 2y ago');
  // A time a little ahead of the clock reads as now.
  expect(JobsList.postedLabel(hoursAgo(-1), now)).toBe('Posted just now');
  expect(JobsList.postedLabel('', now)).toBe('');
});
