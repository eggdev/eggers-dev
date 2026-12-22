import { expect, test } from 'bun:test';
import path from 'node:path';

import { readAgentStats } from '@repo/bank/contract/agent-stats-check';
import * as AgentStats from '@tools/agent-stats';
import * as Fixtures from '@tools/agent-stats/fixtures';
import * as Github from '@tools/agent-stats/github';

test('the collector writes a document the studio takes, and keeps going when a source fails', async () => {
  using dir = Fixtures.tempDir('agent-stats-collect-');
  const t3Home = path.join(dir.root, '.t3');
  Fixtures.t3Database(
    path.join(t3Home, 'userdata/statev2.sqlite'),
    Fixtures.runs,
    Fixtures.threads,
  );
  Fixtures.write(path.join(t3Home, 'userdata/usage-summary-cache-v1.json'), Fixtures.spark);
  const lines: string[] = [];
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
    now: () => Date.parse(Fixtures.asOf),
    search: Fixtures.fakeSearch(Fixtures.github).search,
    sshRead: (host: string) =>
      host === 'mini' ? Promise.resolve(Fixtures.mini) : Promise.reject(new Error('timed out')),
    githubLogin: () => Promise.resolve('octo'),
    log: (line: string) => lines.push(line),
  };
  const { document, failed } = await AgentStats.collect(options, deps);
  expect(failed).toEqual([]);
  expect('document' in readAgentStats(structuredClone(document), Date.parse(Fixtures.asOf))).toBe(
    true,
  );
  expect(document.usage?.machines).toHaveLength(2);
  expect(lines).toEqual([
    expect.stringContaining('Could not read the usage of Old laptop (gone): Error: timed out.'),
  ]);
  // A second run reads the GitHub months from the cache.
  const again = Fixtures.fakeSearch(Fixtures.github);
  await AgentStats.collect(options, { ...deps, search: again.search });
  expect(
    again.queries.every((query) => query.includes('2026-12-01') || query.startsWith('oldest')),
  ).toBe(true);
  // A GitHub refusal leaves the source out, and the rest still goes.
  const refused = await AgentStats.collect(options, {
    ...deps,
    search: () => Promise.reject(new Github.RateLimitedError('secondary rate limit')),
    log: () => {},
  });
  expect(refused.failed).toEqual(['github']);
  expect(refused.document.github).toBeNull();
  expect(refused.document.t3?.total.runs).toBe(4);
});

test('the upload sends the service token as Access headers, and refuses to run without it', async () => {
  using dir = Fixtures.tempDir('agent-stats-upload-');
  const document = {
    version: 1 as const,
    asOf: Fixtures.asOf,
    github: null,
    t3: null,
    usage: null,
  };
  const sent: Request[] = [];
  const send = (input: string | URL | Request, init?: RequestInit) => {
    sent.push(input instanceof Request ? input : new Request(input.toString(), init));
    return Promise.resolve(new Response('{"asOf":"x"}', { status: 200 }));
  };
  const answer = await AgentStats.upload(
    document,
    'https://studio.example.test',
    { CF_ACCESS_CLIENT_ID: 'id.access', CF_ACCESS_CLIENT_SECRET: 'not-printed' },
    Object.assign(send, { preconnect: () => {} }),
  );
  expect(answer.status).toBe(200);
  expect(sent[0]?.url).toBe('https://studio.example.test/studio/agent-stats');
  expect(sent[0]?.headers.get('cf-access-client-id')).toBe('id.access');
  expect(sent[0]?.headers.get('cf-access-client-secret')).toBe('not-printed');
  expect(AgentStats.upload(document, 'https://studio.example.test', {})).rejects.toThrow(
    'CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET are not set.',
  );
  expect(dir.root).toBeTruthy();
});

test('an ssh machine with no label is Machine 2, 3 and on, never its host name', () => {
  expect(AgentStats.sshMachines(['dev-hub=Mac mini', 'build-box', 'other=a=b'])).toEqual([
    { host: 'dev-hub', label: 'Mac mini' },
    { host: 'build-box', label: 'Machine 3' },
    { host: 'other', label: 'a=b' },
  ]);
});

test('a source the studio would refuse is left out, and the others still go', async () => {
  using dir = Fixtures.tempDir('agent-stats-collect-');
  const t3Home = path.join(dir.root, '.t3');
  // A run that completes after the document's moment makes a day the check refuses.
  Fixtures.t3Database(
    path.join(t3Home, 'userdata/statev2.sqlite'),
    [
      ...Fixtures.runs,
      {
        thread: 't1',
        provider: 'claudeAgent',
        start: '2026-12-09T10:00:00.000Z',
        end: '2026-12-09T11:00:00.000Z',
      },
    ],
    Fixtures.threads,
  );
  Fixtures.write(path.join(t3Home, 'userdata/usage-summary-cache-v1.json'), Fixtures.spark);
  const lines: string[] = [];
  const { document, failed } = await AgentStats.collect(
    {
      t3Home,
      home: dir.root,
      label: 'DGX Spark',
      ssh: [],
      cacheDir: path.join(dir.root, 'cache'),
      timeZone: 'UTC',
      skip: new Set(['github']),
      githubLogin: 'octo',
    },
    {
      now: () => Date.parse(Fixtures.asOf),
      search: Fixtures.fakeSearch(Fixtures.github).search,
      sshRead: () => Promise.reject(new Error('unused')),
      githubLogin: () => Promise.resolve('octo'),
      log: (line) => lines.push(line),
    },
  );
  expect(failed).toEqual(['t3']);
  expect(document.t3).toBeNull();
  expect(document.usage?.agents.length).toBeGreaterThan(0);
  expect(lines[0]).toContain(
    'The t3 source is left out, since the studio would refuse it: t3.agents[0].lastUse',
  );
});
