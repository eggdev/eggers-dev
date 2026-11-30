import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { formatPins, pinsFile, readPins } from '@tools/ci-runner/pins';

test('pins.json holds the versions that the repository pins', async () => {
  const root = `${import.meta.dir}/../..`;
  const recorded = await Bun.file(`${root}/${pinsFile}`).text();
  const message = `${pinsFile} differs from mise.toml or bun.lock. Run: bun tools/ci-runner/pins.ts --write. After the merge, run tools/ci-runner/install.sh to rebuild the runner image.`;
  expect(recorded, message).toBe(formatPins(await readPins(root)));
});

test('readPins refuses a lockfile with two Playwright versions', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'ci-runner-pins-'));
  await Bun.write(`${root}/mise.toml`, '[tools]\nbun = "1.4.2"\n');
  await Bun.write(
    `${root}/bun.lock`,
    '"playwright-core": ["playwright-core@1.0.0"\n"playwright-core": ["playwright-core@2.0.0"\n',
  );
  try {
    await expect(readPins(root)).rejects.toThrow('exactly one playwright-core');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
