import { expect, test } from 'bun:test';

import { chatClient } from '@repo/chat/runtime/client';
import { proveClaims } from '@repo/sync/testing/claims';

test('the chat contract makes no claim of a command, so there is nothing to break', () => {
  const report = proveClaims(chatClient);
  expect(chatClient.contract.commands).toHaveLength(0);
  expect(report.checked).toEqual([]);
});
