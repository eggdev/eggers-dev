import { expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import * as TaskTimings from '@tools/task-timings';

const task = (project: string, target: string, ts: number, dur: number, status = 'success') => ({
  ph: 'X',
  name: `${project}:${target}`,
  ts,
  dur,
  pid: 1,
  args: { target: { project, target }, status },
});

test('a batch of tasks that share one process counts once, and each cache hit counts alone', () => {
  const timings = TaskTimings.timingsOf([
    { ph: 'M', name: 'process_name' },
    task('a', 'lint', 0, 3_000_000),
    task('b', 'lint', 0, 3_000_000),
    task('a', 'test', 0, 3_000_000),
    task('c', 'lint', 5, 0, 'local-cache'),
    task('d', 'lint', 5, 0, 'local-cache'),
  ]);
  expect(timings).toEqual([
    { name: 'lint (batch of 2 projects)', seconds: 3, status: 'success' },
    { name: 'a:test', seconds: 3, status: 'success' },
    { name: 'c:lint', seconds: 0, status: 'local-cache' },
    { name: 'd:lint', seconds: 0, status: 'local-cache' },
  ]);
});

test('the report lists the slowest tasks first and marks cache hits', () => {
  const report = TaskTimings.slowestReport(
    [
      { name: 'a:test', seconds: 1.25, status: 'success' },
      { name: 'b:test', seconds: 9, status: 'failure' },
      { name: 'c:lint', seconds: 0, status: 'local-cache' },
    ],
    2,
  );
  expect(report).toEqual([
    'Slowest tasks (3 timed, 1 from the cache):',
    '   9.0 s  b:test  [failure]',
    '   1.3 s  a:test',
  ]);
  expect(TaskTimings.slowestReport([])).toEqual([]);
});

test('a step that wrote no profile shows no old times', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'timings-'));
  const file = TaskTimings.profileFile(root, 0);
  writeFileSync(path.join(root, file), JSON.stringify([task('a', 'test', 0, 1_000_000)]));
  expect(TaskTimings.readTimings(root, [file])).toHaveLength(1);
  expect(TaskTimings.readTimings(root, [TaskTimings.profileFile(root, 0)])).toEqual([]);
});
