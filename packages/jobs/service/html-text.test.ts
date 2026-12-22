import { expect, test } from 'bun:test';

import * as Jobs from '@repo/jobs/contract/jobs';
import * as HtmlText from '@repo/jobs/service/html-text';
import * as Fixtures from '@repo/jobs/testing/fixtures';

test('a hostile posting loses its script, its style, its handlers and every tag', () => {
  const text = HtmlText.textOf(Fixtures.hostilePosting);
  expect(text).toBe('Build the ledger service.\n\n• Rust & Go\n\n• On call 1 week in 6\n\nApply');
  for (const unsafe of [
    '<',
    '>',
    'script',
    'onmouseover',
    'onerror',
    'alert',
    'cookie',
    'javascript',
    'display',
  ]) {
    expect(text).not.toContain(unsafe);
  }
});

test('blocks end their lines, and spaces collapse', () => {
  expect(HtmlText.textOf('<h2>About   us</h2><p>We make <em>maps</em>.<br>Small team.</p>')).toBe(
    'About us\n\nWe make maps.\nSmall team.',
  );
});

test('entities decode once, and a decoded tag is text only after the tags are gone', () => {
  expect(
    HtmlText.decodeEntities('&lt;p&gt;Fish &amp;amp; chips&#33; &#x2014; &nbsp;ok&unknown;'),
  ).toBe('<p>Fish &amp; chips! —  ok&unknown;');
  expect(HtmlText.textOf('<p>Use &lt;script&gt; tags safely</p>')).toBe('Use <script> tags safely');
});

test('control characters go, and an entity that names one is dropped', () => {
  const controls = [0x00, 0x07, 0x20_28].map((code) => String.fromCodePoint(code));
  expect(HtmlText.plainText(`A${controls[0]}B${controls[1]}C${controls[2]}D`)).toBe('ABCD');
  expect(HtmlText.decodeEntities('x&#0;y&#x1b;z&#xD800;')).toBe('xyz');
});

test('an unclosed script drops the rest, and a long posting is cut with an ellipsis', () => {
  expect(HtmlText.textOf('<p>Keep</p><script>steal()')).toBe('Keep');
  const long = HtmlText.textOf(`<p>${'word '.repeat(10_000)}</p>`);
  expect(long.length).toBeLessThanOrEqual(Jobs.jobsLimits.posting);
  expect(long.endsWith('…')).toBe(true);
});

test('preserves UTF-16 expanding characters across dropped blocks and strips forms with long class attributes', () => {
  expect(HtmlText.textOf('<p>İstanbul</p><style>.x{}</style><p>Hiring</p>')).toBe(
    'İstanbul\n\nHiring',
  );
  expect(
    HtmlText.textOf(
      `<p>Build Go services.</p><form class="${'x'.repeat(800)}"><p>Secret form body</p></form>`,
    ),
  ).toBe('Build Go services.');
});
