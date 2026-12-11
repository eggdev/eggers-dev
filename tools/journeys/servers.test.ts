import { expect, test } from 'bun:test';
import path from 'node:path';

const repo = path.resolve(import.meta.dirname, '../..');

test('a clean server stop lets the runner exit without waiting for the 15 s fallback', async () => {
  // A leftover timer keeps Bun alive even after stopServers resolves, so check process exit.
  const script = `
    import { stopServers } from './tools/journeys/servers.ts';
    const dev = Bun.spawn(['sleep', '30']);
    await stopServers(dev);
    if (dev.signalCode !== 'SIGINT') process.exitCode = 1;
  `;
  const runner = Bun.spawn([process.execPath, '-e', script], { cwd: repo, timeout: 3000 });
  expect(await runner.exited).toBe(0);
});
