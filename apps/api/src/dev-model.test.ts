import { expect, test } from 'bun:test';

import { devModelFlags, devProvider } from '@/dev-model';

test('a dev run calls no model and starts no remote AI session, unless MODEL_PROVIDER=workers-ai opts in', () => {
  for (const provider of [undefined, 'anthropic', 'something']) {
    expect(devProvider({ MODEL_PROVIDER: provider })).toBe('off');
    expect(devModelFlags({ MODEL_PROVIDER: provider })).toEqual(['--local']);
  }
  expect(devProvider({ MODEL_PROVIDER: 'workers-ai' })).toBe('workers-ai');
  expect(devModelFlags({ MODEL_PROVIDER: 'workers-ai' })).toEqual([]);
});
