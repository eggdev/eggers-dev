import { expect, test } from 'bun:test';
import path from 'node:path';

import { readAgentStats } from '@repo/bank/contract/agent-stats-check';
import { collect, upload } from '@tools/agent-stats';
import {
  asOf,
  fakeSearch,
  github,
  mini,
  runs,
  spark,
  t3Database,
  tempDir,
  threads,
  write,
} from '@tools/agent-stats/fixtures';
import { RateLimitedError } from '@tools/agent-stats/github';

test('the collector writes a document the studio takes, and keeps going when a source fails', async () => {
  using dir = tempDir('agent-stats-collect-');
  const t3Home = path.join(dir.root, '.t3');
  t3Database(path.join(t3Home, 'userdata/statev2.sqlite'), runs, threads);
  write(path.join(t3Home, 'userdata/usage-summary-cache-v1.json'), spark);
  const lines: Array<string> = [];
  const options = {
    t3Home,
    home: dir.root,
    label: 'DGX Spark',
    ssh: [
      { host: 'mini', label: 'Mac mini' },
      { host: 'gone', label: 'Old laptop' },
    ],
    cacheDir: path.join(dir.root, 'cache'),
    timeZone: 'UTC',
    skip: new Set<'github' | 't3' | 'usage'>(),
    githubLogin: 'octo',
  };
  const deps = {
    now: () => Date.parse(asOf),
    search: fakeSearch(github).search,
    sshRead: (host: string) =>
      host === 'mini' ? Promise.resolve(mini) : Promise.reject(new Error('timed out')),
    githubLogin: () => Promise.resolve('octo'),
    log: (line: string) => lines.push(line),
  };
  const { document, failed } = await collect(options, deps);
  expect(failed).toEqual([]);
  expect('document' in readAgentStats(structuredClone(document), Date.parse(asOf))).toBe(true);
  expect(document.usage?.machines).toHaveLength(2);
  expect(lines).toEqual([
    expect.stringContaining('Could not read the usage of Old laptop (gone): Error: timed out.'),
  ]);
  // A second run reads the GitHub months from the cache.
  const again = fakeSearch(github);
  await collect(options, { ...deps, search: again.search });
  expect(
    again.queries.every((query) => query.includes('2026-12-01') || query.startsWith('oldest')),
  ).toBe(true);
  // A GitHub refusal leaves the source out, and the rest still goes.
  const refused = await collect(options, {
    ...deps,
    search: () => Promise.reject(new RateLimitedError('secondary rate limit')),
    log: () => {},
  });
  expect(refused.failed).toEqual(['github']);
  expect(refused.document.github).toBeNull();
  expect(refused.document.t3?.total.runs).toBe(4);
});

test('the upload sends the service token as Access headers, and refuses to run without it', async () => {
  using dir = tempDir('agent-stats-upload-');
  const document = { version: 1 as const, asOf, github: null, t3: null, usage: null };
  const sent: Array<Request> = [];
  const send = (input: string | URL | Request, init?: RequestInit) => {
    sent.push(input instanceof Request ? input : new Request(input.toString(), init));
    return Promise.resolve(new Response('{"asOf":"x"}', { status: 200 }));
  };
  const answer = await upload(
    document,
    'https://studio.example.test',
    { CF_ACCESS_CLIENT_ID: 'id.access', CF_ACCESS_CLIENT_SECRET: 'not-printed' },
    Object.assign(send, { preconnect: () => {} }),
  );
  expect(answer.status).toBe(200);
  expect(sent[0]?.url).toBe('https://studio.example.test/studio/agent-stats');
  expect(sent[0]?.headers.get('cf-access-client-id')).toBe('id.access');
  expect(sent[0]?.headers.get('cf-access-client-secret')).toBe('not-printed');
  expect(upload(document, 'https://studio.example.test', {})).rejects.toThrow(
    'CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET are not set.',
  );
  expect(dir.root).toBeTruthy();
});
