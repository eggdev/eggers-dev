import * as CheckEffectCopies from '@tools/check-effect-copies';

/**
 * Test preload, wired first in bunfig.toml. A second copy of Effect makes
 * tests fail far from the cause, so `bun test` stops before the first test and
 * prints the copies and the fix. See docs/contributing/testing.md#one-copy-of-effect.
 */
const root = CheckEffectCopies.workspaceRoot(process.cwd());
const failure = root === null ? null : CheckEffectCopies.effectCopiesFailure(root);
if (failure) {
  console.error(failure);
  process.exit(1);
}
