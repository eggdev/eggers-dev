import { expect, test } from 'bun:test';

import type { PublicPage } from '@features/public-page/components/public-page-source';

import { clipped, scriptJson, seoOf } from '@/lib/public-page/seo';

/** An invented public page, as the loader builds it. */
const page: PublicPage = {
  name: 'Robin Vale',
  first: 'Robin',
  headline: 'Backend engineer who makes payments boring',
  pitch: 'I like the parts of a product\nthat nobody notices when they work.',
  contact: {
    email: 'robin.vale@example.com',
    phone: '+1 555 010 0199',
    place: 'Lisbon, open to remote work in Europe',
    links: [
      { label: 'Site', url: 'https://example.com/robin' },
      { label: 'Code', url: 'https://code.example.com/rvale' },
    ],
  },
  questions: [],
  projects: [],
  updatedAt: '2026-11-21T12:00:00.000Z',
};
const origin = 'https://robin.example.com';

/** The value of one meta tag of a head. */
function metaOf(head: ReturnType<typeof seoOf>, key: string) {
  return head.meta.find((tag) => ('property' in tag ? tag.property : tag.name) === key)?.content;
}

/** The structured data of a head, as a search engine parses it. */
function dataOf(head: ReturnType<typeof seoOf>) {
  return JSON.parse(head.jsonLd ?? 'null');
}

test('the head names the owner and the headline, and describes the page with the pitch', () => {
  const head = seoOf(page, origin);
  expect(head.title).toBe('Robin Vale · Backend engineer who makes payments boring');
  expect(head.description).toBe(
    'I like the parts of a product that nobody notices when they work.',
  );
  expect(head.robots).toBe('index, follow');
  expect(head.canonical).toBe('https://robin.example.com/');
  expect(metaOf(head, 'og:type')).toBe('profile');
  expect(metaOf(head, 'og:url')).toBe('https://robin.example.com/');
  expect(metaOf(head, 'og:site_name')).toBe('Robin Vale');
  expect(metaOf(head, 'og:description')).toBe(head.description);
  expect(metaOf(head, 'twitter:card')).toBe('summary');
  expect(metaOf(head, 'twitter:title')).toBe(head.title);
  expect(metaOf(head, 'og:image')).toBeUndefined();
});

test('with no headline the title is the name, and the headline describes a page with no pitch', () => {
  expect(seoOf({ ...page, headline: '' }, origin).title).toBe('Robin Vale');
  expect(seoOf({ ...page, pitch: '' }, origin).description).toBe(page.headline);
  const bare = seoOf({ ...page, headline: '', pitch: '' }, origin);
  expect(bare.description).toBeUndefined();
  expect(metaOf(bare, 'og:description')).toBeUndefined();
  expect(metaOf(bare, 'twitter:description')).toBeUndefined();
});

test('a long pitch is cut at the end of a word, with an ellipsis', () => {
  const long = `${'Payments and queues and build tools. '.repeat(8)}`;
  const description = clipped(long);
  expect(description.length).toBeLessThanOrEqual(155);
  expect(description.endsWith('…')).toBe(true);
  expect(long.replaceAll(/\s+/gu, ' ')).toContain(description.slice(0, -1));
  expect(description).toBe(clipped(long.replaceAll(' ', '\n  ')));
  expect(clipped('Short.')).toBe('Short.');
});

test('the structured data is a ProfilePage of a Person, from the profile alone', () => {
  expect(dataOf(seoOf(page, origin))).toEqual({
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: 'https://robin.example.com/',
    dateModified: '2026-11-21T12:00:00.000Z',
    mainEntity: {
      '@type': 'Person',
      name: 'Robin Vale',
      url: 'https://robin.example.com/',
      description: 'I like the parts of a product that nobody notices when they work.',
      disambiguatingDescription: 'Backend engineer who makes payments boring',
      email: 'robin.vale@example.com',
      telephone: '+1 555 010 0199',
      sameAs: ['https://example.com/robin', 'https://code.example.com/rvale'],
    },
  });
  const bare = dataOf(seoOf({ ...page, pitch: '', headline: '', contact: {} }, origin)).mainEntity;
  expect(bare).toEqual({
    '@type': 'Person',
    name: 'Robin Vale',
    url: 'https://robin.example.com/',
  });
});

test('no profile text can close the script element of the structured data', () => {
  const hostile = `</script><script>alert(1)</script><!-- & ${String.fromCodePoint(0x20_28)}`;
  const head = seoOf({ ...page, pitch: hostile, name: '<b>Robin</b>' }, origin);
  expect(head.jsonLd).not.toContain('<');
  expect(head.jsonLd).not.toContain('>');
  expect(dataOf(head).mainEntity.description).toBe(clipped(hostile));
  expect(dataOf(head).mainEntity.name).toBe('<b>Robin</b>');
  expect(JSON.parse(scriptJson({ text: hostile }))).toEqual({ text: hostile });
});

test('a page that is not set up asks not to be indexed, and holds no address and no preview', () => {
  const head = seoOf(null, origin);
  expect(head).toEqual({ title: 'This page is not set up', robots: 'noindex', meta: [] });
});

test('with no origin the head leaves out each absolute address', () => {
  const head = seoOf(page, null);
  expect(head.canonical).toBeUndefined();
  expect(head.jsonLd).toBeUndefined();
  expect(metaOf(head, 'og:url')).toBeUndefined();
  expect(head.title).toBe('Robin Vale · Backend engineer who makes payments boring');
});
