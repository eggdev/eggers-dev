import { describe, expect, test } from 'bun:test';

import * as Sanitize from '@repo/references/contract/sanitize';

describe('references sanitization and validation', () => {
  test('strips HTML tags, script/style blocks, angle brackets, and control/bidi characters', () => {
    const raw =
      '  <b>Alex</b> <script>alert(1)</script><style>body{}</style> Smith\u0000\u0007\u202E\u200B <img src=x  ';
    expect(Sanitize.stripHtmlAndControls(raw)).toBe('Alex Smith');
  });

  test('preserves plain multiline paragraphs while stripping controls and HTML', () => {
    const raw = 'Line 1\r\n<b>Line 2</b>\u0000\u202E\n\n\n\nLine 3\twith tab  ';
    expect(Sanitize.stripHtmlAndControls(raw, { multiline: true })).toBe(
      'Line 1\n Line 2\n\nLine 3 with tab',
    );
  });

  test('escapes HTML special characters for rendered output', () => {
    expect(Sanitize.escapeHtml(`<script>alert("x" & 'y')</script>`)).toBe(
      '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;',
    );
  });

  test('validates emails strictly and rejects header injection or malformed addresses', () => {
    expect(Sanitize.validateEmail('  Alex.Smith+hiring@Example.COM  ')).toBe(
      'alex.smith+hiring@example.com',
    );
    expect(Sanitize.validateEmail('victim@example.test\r\nBcc: evil@example.test')).toBeUndefined();
    expect(Sanitize.validateEmail('victim@example.test\nSubject: Pwned')).toBeUndefined();
    expect(Sanitize.validateEmail('Alex <alex@example.test>')).toBeUndefined();
    expect(Sanitize.validateEmail('not-an-email')).toBeUndefined();
    expect(Sanitize.validateEmail('a@localhost')).toBeUndefined();
    expect(Sanitize.validateEmail('..dots@example.test')).toBeUndefined();
    expect(Sanitize.validateEmail('a@b.c')).toBeUndefined();
  });

  test('enforces required fields and length caps on visitor introduction requests', () => {
    const tooLong = 'a'.repeat(Sanitize.referencesLimits.contextMessage + 1);
    expect(
      Sanitize.validateIntroRequest({
        referenceId: 'ref-1',
        requesterName: 'Taylor',
        requesterEmail: 'taylor@example.test',
        contextMessage: tooLong,
      }),
    ).toEqual({
      ok: false,
      problem: `Keep your note to at most ${Sanitize.referencesLimits.contextMessage} characters.`,
    });

    const exactCap = 'x'.repeat(Sanitize.referencesLimits.contextMessage);
    const ok = Sanitize.validateIntroRequest({
      referenceId: 'ref-1',
      requesterName: '<b>Taylor</b>\r\nReed',
      requesterEmail: 'TAYLOR@example.test',
      requesterCompanyRole: 'VP Eng <script>x</script> at Acme',
      contextMessage: exactCap,
    });
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value.requesterName).toBe('Taylor Reed');
      expect(ok.value.requesterEmail).toBe('taylor@example.test');
      expect(ok.value.requesterCompanyRole).toBe('VP Eng at Acme');
      expect(ok.value.contextMessage.length).toBe(500);
    }

    expect(
      Sanitize.validateIntroRequest({
        referenceId: 'ref-1',
        requesterName: '   <b></b>  ',
        requesterEmail: 'taylor@example.test',
      }),
    ).toEqual({ ok: false, problem: 'Enter your name.' });
  });
});
