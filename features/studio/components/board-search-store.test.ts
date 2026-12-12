import { expect, test } from 'bun:test';

import { createBoardSearchStore } from '@features/studio/components/board-search-store';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((_resolve, _reject) => {
    resolve = _resolve;
    reject = _reject;
  });
  return { promise, resolve, reject };
}

function tick(ms = 10): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(() => {
      resolve();
    }, ms);
  });
}

test('createBoardSearchStore tracks dataKey independently of loading key, refreshes on version change, and handles sync errors', async () => {
  const store = createBoardSearchStore<string>();
  const first = deferred<string>();
  const second = deferred<string>();
  const notifications: Array<string> = [];

  const unsub1 = store.subscribe(
    'q=alpha',
    true,
    () => first.promise,
    () => notifications.push(store.getSnapshot().status),
    'v1',
  );
  expect(store.getSnapshot()).toMatchObject({ status: 'loading', key: 'q=alpha', dataKey: '' });
  first.resolve('alpha-result');
  await tick();
  expect(store.getSnapshot()).toEqual({
    status: 'ready',
    data: 'alpha-result',
    key: 'q=alpha',
    dataKey: 'q=alpha',
    dataVersion: 'v1',
  });
  unsub1();

  const unsub2 = store.subscribe(
    'q=beta',
    true,
    () => second.promise,
    () => {},
    'v1',
  );
  expect(store.getSnapshot()).toMatchObject({
    status: 'loading',
    key: 'q=beta',
    dataKey: 'q=alpha',
    dataVersion: 'v1',
    data: 'alpha-result',
  });
  second.resolve('beta-result');
  await tick();
  expect(store.getSnapshot().dataKey).toBe('q=beta');
  unsub2();

  const unsub3 = store.subscribe(
    'q=boom',
    true,
    () => {
      throw new Error('boom');
    },
    () => {},
    'v1',
  );
  await tick();
  expect(store.getSnapshot().status).toBe('failed');
  expect(notifications.length).toBeGreaterThanOrEqual(2);
  unsub3();
});
