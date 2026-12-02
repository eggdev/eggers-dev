import { expect, test } from 'bun:test';

import { lint } from '@tools/testing/lint-imports';

const plugins = ['eslint', 'repo-effect'];

test('a screen that loads its data in an effect fails twice: the effect and the request', async () => {
  expect(
    await lint(
      {
        'features/polls/screens/polls-screen.tsx': [
          "import { useEffect, useState } from 'react';",
          'export function PollsScreen() {',
          '  const [polls, setPolls] = useState([]);',
          "  useEffect(() => { fetch('/api/polls').then((r) => r.json()).then(setPolls); }, []);",
          '  return polls.length;',
          '}',
        ].join('\n'),
      },
      plugins,
    ),
  ).toEqual([
    'features/polls/screens/polls-screen.tsx eslint/no-restricted-globals',
    'features/polls/screens/polls-screen.tsx eslint/no-restricted-imports',
  ]);
});

test('each way around the effect ban fails', async () => {
  expect(
    await lint(
      {
        'features/polls/components/a.tsx':
          "import { useLayoutEffect } from 'react'; export const x = useLayoutEffect;",
        'features/polls/components/b.tsx':
          "import { useEffect as onMount } from 'react'; export const x = onMount;",
        'features/polls/components/c.tsx':
          "import * as React from 'react'; export const x = React.useEffect;",
        'features/polls/components/d.tsx':
          "import React from 'react'; export const x = React.useInsertionEffect;",
        'packages/polls/service/polls.ts':
          "import { useEffect } from 'react'; export const x = useEffect;",
      },
      plugins,
    ),
  ).toEqual([
    'features/polls/components/a.tsx eslint/no-restricted-imports',
    'features/polls/components/b.tsx eslint/no-restricted-imports',
    'features/polls/components/c.tsx eslint/no-restricted-imports',
    'features/polls/components/c.tsx repo-effect/no-react-effects',
    'features/polls/components/d.tsx repo-effect/no-react-effects',
    'packages/polls/service/polls.ts eslint/no-restricted-imports',
  ]);
  expect(
    await lint(
      {
        'packages/sync/ui/sync-provider.tsx':
          "import { useEffect, useSyncExternalStore } from 'react'; export const x = [useEffect, useSyncExternalStore];",
        'features/polls/screens/list.tsx':
          "import { useState } from 'react'; export const x = useState;",
      },
      plugins,
    ),
  ).toEqual([]);
});

test('client code never uses the network or device storage, and the sync engine may', async () => {
  expect(
    await lint(
      {
        'apps/web/src/save.ts': "window.localStorage.setItem('draft', '1');",
        'features/polls/gate.ts': "export const socket = new WebSocket('wss://x');",
        'packages/polls/contract/polls.ts': "export const ping = () => navigator.sendBeacon('/a');",
        'packages/polls/commands/rename-note.ts': 'export const db = indexedDB;',
        'packages/polls/ui/use-polls.ts': "export const load = () => globalThis.fetch('/a');",
      },
      plugins,
    ),
  ).toEqual([
    'apps/web/src/save.ts eslint/no-restricted-properties',
    'features/polls/gate.ts eslint/no-restricted-globals',
    'packages/polls/commands/rename-note.ts eslint/no-restricted-globals',
    'packages/polls/contract/polls.ts eslint/no-restricted-properties',
    'packages/polls/ui/use-polls.ts eslint/no-restricted-properties',
  ]);
  expect(
    await lint(
      {
        'packages/sync/runtime/local-database.ts': 'export const db = indexedDB;',
        'packages/sync/ui/online.ts': "export const ping = () => fetch('/health');",
        'packages/polls/commands/rename-note.server.ts': "export const ping = () => fetch('/a');",
        'apps/api/src/main.ts': "export const ping = () => fetch('/a');",
      },
      plugins,
    ),
  ).toEqual([]);
});

test('client code imports Effect and schemas as types only', async () => {
  expect(
    await lint(
      {
        'features/polls/components/note-row.tsx':
          "import { Note } from '@repo/polls/types/note'; export const x = Note;",
        'packages/polls/ui/use-polls.ts':
          "import { Schema } from 'effect'; export const x = Schema;",
        'packages/polls/contract/polls.ts':
          "import { RpcClient } from 'effect/rpc'; export const x = RpcClient;",
      },
      plugins,
    ),
  ).toEqual([
    'features/polls/components/note-row.tsx eslint/no-restricted-imports',
    'packages/polls/contract/polls.ts eslint/no-restricted-imports',
    'packages/polls/ui/use-polls.ts eslint/no-restricted-imports',
  ]);
  expect(
    await lint(
      {
        'features/polls/components/note-row.tsx':
          "import type { Note } from '@repo/polls/types/note'; import { type Effect } from 'effect'; export type X = [Note, Effect.Effect<1>];",
        'packages/polls/types/note.ts': "import { Schema } from 'effect'; export const x = Schema;",
        'packages/polls/screens.test.tsx':
          "import { Effect } from 'effect'; export const x = Effect;",
      },
      plugins,
    ),
  ).toEqual([]);
});

test('only an edge runs an Effect, and server code fails with tagged errors', async () => {
  expect(
    await lint(
      {
        'packages/polls/service/polls.ts': [
          "import { Effect } from 'effect';",
          'export async function rename(id: string) {',
          "  if (!id) { throw new Error('missing'); }",
          '  return Effect.runPromise(Effect.succeed(id));',
          '}',
          'export const wait = () => new Promise((resolve) => setTimeout(resolve, 1));',
        ].join('\n'),
        'packages/polls/commands/rename-note.server.ts':
          'export const run = async () => { throw new Error("x"); };',
        'features/polls/gate.ts':
          "import type { Effect } from 'effect'; declare const E: typeof Effect; export const x = E.runSync;",
      },
      ['repo-effect'],
    ),
  ).toEqual([
    'packages/polls/commands/rename-note.server.ts repo-effect/tagged-errors',
    'packages/polls/commands/rename-note.server.ts repo-effect/tagged-errors',
    'packages/polls/service/polls.ts repo-effect/run-at-edges',
    'packages/polls/service/polls.ts repo-effect/tagged-errors',
    'packages/polls/service/polls.ts repo-effect/tagged-errors',
    'packages/polls/service/polls.ts repo-effect/tagged-errors',
  ]);
  expect(
    await lint(
      {
        'packages/sync/runtime/transport.ts':
          "import { Effect } from 'effect'; export const go = () => Effect.runFork(Effect.void);",
        'apps/api/src/main.ts':
          "import { Effect } from 'effect'; export const go = () => Effect.runPromise(Effect.void);",
        'packages/polls/service/polls.test.ts':
          "import { Effect } from 'effect'; export const go = async () => { await Effect.runPromise(Effect.void); throw new Error('x'); };",
        'packages/runtime/package.json': JSON.stringify({ nx: { tags: ['type:tool'] } }),
        'packages/runtime/service/session-queue.ts':
          'export async function next() { throw new Error("x"); }',
      },
      ['repo-effect'],
    ),
  ).toEqual([]);
});

const made = (fallback: string) =>
  `export const saved = (rows: Array<{ id: string }>, row: { id: string }) => rows[0] ?? ${fallback};\n`;

test('a repo mapping may not stand in the written row for a missing one', async () => {
  expect(
    await lint(
      {
        'packages/polls/repo/a.ts': made('row'),
        'packages/polls/repo/b.ts': made('{ ...row, id: "x" }'),
        'packages/polls/repo/c.ts': made('row.id'),
        'packages/polls/repo/d.test.ts': made('row'),
        'packages/polls/service/e.ts': made('row'),
      },
      ['repo-effect'],
    ),
  ).toEqual([
    'packages/polls/repo/a.ts repo-effect/no-made-up-rows',
    'packages/polls/repo/b.ts repo-effect/no-made-up-rows',
  ]);
});
