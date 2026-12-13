import { expect, test } from 'bun:test';

import { devDecisionProvider, devModelFlags, devProvider } from '@/dev-model';

test('a dev run calls no model and starts no remote AI session, unless MODEL_PROVIDER=workers-ai opts in', () => {
  for (const provider of [undefined, 'anthropic', 'something']) {
    expect(devProvider({ MODEL_PROVIDER: provider })).toBe('off');
    expect(devModelFlags({ MODEL_PROVIDER: provider })).toEqual(['--local']);
  }
  expect(devProvider({ MODEL_PROVIDER: 'workers-ai' })).toBe('workers-ai');
  expect(devModelFlags({ MODEL_PROVIDER: 'workers-ai' })).toEqual([]);
});

test('a dev run disables Laya unless DECISION_PROVIDER=laya and LAYA_BASE_URL are set', () => {
  expect(devDecisionProvider({})).toBe('off');
  expect(devDecisionProvider({ DECISION_PROVIDER: 'laya' })).toBe('off');
  expect(devDecisionProvider({ DECISION_PROVIDER: 'laya', LAYA_BASE_URL: '   ' })).toBe('off');
  expect(devDecisionProvider({ LAYA_BASE_URL: 'http://127.0.0.1:8000' })).toBe('off');
  expect(
    devDecisionProvider({ DECISION_PROVIDER: 'laya', LAYA_BASE_URL: 'http://127.0.0.1:8000' }),
  ).toBe('laya');
});
