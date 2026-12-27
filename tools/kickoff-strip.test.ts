import { expect, test } from 'bun:test';
import { rm } from 'node:fs/promises';
import path from 'node:path';

import * as KickoffStrip from '@tools/kickoff-strip';
import { inRepo } from '@tools/testing/in-repo';

test('a commit is the starter only as the root commit of a full clone, with KICKOFF.md', async () => {
  await inRepo({ 'KICKOFF.md': '# Kickoff\n' }, async (root) => {
    const git = (...args: string[]) =>
      Bun.spawnSync(['git', '-C', root, '-c', 'user.name=t', '-c', 'user.email=t@t', ...args])
        .stdout.toString()
        .trim();
    git('init', '--quiet');
    git('add', '--all');
    git('commit', '--quiet', '--message', 'The template copy');
    const first = git('rev-parse', 'HEAD');
    expect(await KickoffStrip.starterAt(root, first)).toBe(true);
    // A commit with a parent that has KICKOFF.md: a product that added it back, an installed
    // project that lost its manifest, or Clutch and its forks.
    git('commit', '--quiet', '--allow-empty', '--message', 'Later');
    expect(await KickoffStrip.starterAt(root, 'HEAD')).toBe(false);
    // In a shallow clone the boundary commit has no parent either, and it proves nothing.
    const clone = `${root}-shallow`;
    git('clone', '--quiet', '--depth', '1', `file://${root}`, clone);
    expect(await KickoffStrip.starterAt(clone, 'HEAD')).toBe(false);
    await rm(clone, { recursive: true, force: true });
    // A root commit with an install manifest.
    git('checkout', '--quiet', '--orphan', 'installed');
    await Bun.write(path.join(root, '.template-install/manifest.json'), '{}');
    git('add', '--all');
    git('commit', '--quiet', '--message', 'An install');
    expect(await KickoffStrip.starterAt(root, 'HEAD')).toBe(false);
  });
});
