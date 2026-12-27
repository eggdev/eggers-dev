import { expect, test } from 'bun:test';

import * as AutoMergeRules from '@tools/github/auto-merge-rules';
import * as BranchPrefix from '@tools/github/branch-prefix';

const person = { login: 'eggdev', is_bot: false };

test('pr.branchPrefix wins, then the sanitized project and ticket prefix, then clutch/cl-', () => {
  expect(BranchPrefix.branchPrefixOf({ pr: { branchPrefix: 'shop-' }, project: 'shop' })).toBe(
    'shop-',
  );
  expect(BranchPrefix.branchPrefixOf({ project: 'My Shop!', tickets: { prefix: 'SHOP' } })).toBe(
    'my-shop/shop-',
  );
  // With no ticket prefix, the letters of the issue ids stand in.
  expect(BranchPrefix.branchPrefixOf({ project: 'shop' })).toBe('shop/cl-');
  expect(BranchPrefix.branchPrefixOf(null)).toBe(BranchPrefix.defaultBranchPrefix);
  expect(BranchPrefix.configuredBranchPrefix({ tickets: { prefix: 'SHOP' } })).toBeUndefined();
  // A key of the wrong type counts as missing, as a hand-edited clutch.yaml may have one.
  expect(
    BranchPrefix.configuredBranchPrefix({ pr: { branchPrefix: 7 }, project: ['x'], tickets: 'SH' }),
  ).toBeUndefined();
  expect(BranchPrefix.branchPrefixOf({ project: '--Shop  Front--' })).toBe('shop-front/cl-');
  expect(BranchPrefix.branchPrefixOf({ project: '!!!' })).toBe(BranchPrefix.defaultBranchPrefix);
});

test('agent PR detection respects the configured branch prefix', () => {
  const shop = BranchPrefix.branchPrefixOf({ project: 'shop', tickets: { prefix: 'SHOP' } });
  expect(AutoMergeRules.isAgentPr({ headRefName: 'shop/shop-1000-x', author: person }, shop)).toBe(
    true,
  );
  expect(AutoMergeRules.isAgentPr({ headRefName: 'clutch/cl-1000-x', author: person }, shop)).toBe(
    false,
  );
});
