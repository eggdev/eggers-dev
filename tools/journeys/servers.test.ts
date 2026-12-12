import { expect, test } from 'bun:test';
import path from 'node:path';

import { inRepo } from '@tools/testing/in-repo';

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

test('CI waits for tracked browser tests even with running servers, and fails on missing or red tests', async () => {
  const probe = `
    import { startServers } from './tools/journeys/servers.ts';
    await startServers(process.env.FIXTURE, [], new Map(), true);
  `;
  const file = 'packages/sync/runtime/db.browser.test.ts';
  await inRepo(
    {
      [file]:
        "import { test } from 'bun:test'; test('browser', async () => { await Bun.write('tested', 'yes'); });",
      'packages/sync/runtime/untracked.browser.test.ts': "throw new Error('not tracked');",
    },
    async (dir) => {
      const run = () =>
        Bun.spawn([process.execPath, '-e', probe], {
          cwd: repo,
          env: { ...process.env, FIXTURE: dir },
          stdout: 'ignore',
          stderr: 'pipe',
        });
      expect(Bun.spawnSync(['git', 'init', '-q'], { cwd: dir }).exitCode).toBe(0);
      const none = run();
      expect(await none.exited).toBe(1);
      expect(await new Response(none.stderr).text()).toContain(
        'Cannot find the tracked browser tests.',
      );
      expect(Bun.spawnSync(['git', 'add', file], { cwd: dir }).exitCode).toBe(0);
      expect(await run().exited).toBe(0);
      expect(await Bun.file(path.join(dir, 'tested')).text()).toBe('yes');
      await Bun.write(path.join(dir, file), "throw new Error('browser failure');");
      const failed = run();
      expect(await failed.exited).toBe(1);
      expect(await new Response(failed.stderr).text()).toContain('The browser unit tests failed.');
    },
  );
});
