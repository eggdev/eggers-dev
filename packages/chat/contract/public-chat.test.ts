import { expect, test } from 'bun:test';

import * as PublicChat from '@repo/chat/contract/public-chat';

test('fitVerdictOf classifies exact first non-empty lines and ignores non-verdict answers', () => {
  expect(PublicChat.fitVerdictOf('Strong fit.\n\n- Matched Distributed Systems at 100k RPS.')).toBe(
    'strong',
  );
  expect(
    PublicChat.fitVerdictOf('\n\nPartial fit — clarify gaps first.\n\nMissing Rust depth.'),
  ).toBe('partial');
  expect(
    PublicChat.fitVerdictOf('  Not a fit — consider passing.\n\nRole requires hardware ASICs.'),
  ).toBe('not-a-fit');
  expect(PublicChat.fitVerdictOf('**Strong fit.**\n\nEvidence follows.')).toBe('strong');
  expect(PublicChat.fitVerdictOf('I shipped the payments queue in 2024.')).toBe('');
  expect(PublicChat.fitVerdictOf('Summary:\nStrong fit.')).toBe('');
  expect(PublicChat.fitVerdictOf('   \n  ')).toBe('');
});
