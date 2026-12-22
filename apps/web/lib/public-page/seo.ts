import * as PublicPageHtml from '@features/public-page/model/public-page-html';
import type { PublicPage } from '@features/public-page/model/public-page-source';
import * as Search from '@repo/profile/contract/search';

const notSetUpTitle = 'This page is not set up';
const locale = 'en_US';

type MetaTag =
  | { readonly property: string; readonly content: string }
  | { readonly name: string; readonly content: string };

export type PageHead = {
  readonly title: string;
  readonly description?: string;
  readonly robots: string;
  readonly canonical?: string;
  readonly meta: ReadonlyArray<MetaTag>;
  readonly jsonLd?: string;
};

/** Escapes JSON for safe placement inside a `<script>` tag. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll('<', String.raw`\u003c`)
    .replaceAll('>', String.raw`\u003e`)
    .replaceAll('&', String.raw`\u0026`)
    .replaceAll(String.fromCodePoint(0x20_28), String.raw`\u2028`)
    .replaceAll(String.fromCodePoint(0x20_29), String.raw`\u2029`);
}

function profilePageOf(page: PublicPage, url: string) {
  const { contact, search } = page;
  const sameAs = (contact.links ?? []).map((link) => link.url);
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url,
    dateModified: page.updatedAt,
    mainEntity: {
      '@type': 'Person',
      name: page.name,
      url,
      ...(page.pitch ? { description: Search.oneLine(page.pitch) } : {}),
      ...(page.headline ? { disambiguatingDescription: page.headline } : {}),
      ...(contact.email ? { email: contact.email } : {}),
      ...(contact.phone ? { telephone: contact.phone } : {}),
      ...(sameAs.length > 0 ? { sameAs } : {}),
      ...(search.previewImage ? { image: search.previewImage } : {}),
    },
  };
}

export function seoOf(page: PublicPage | null, origin: string | null): PageHead {
  if (!page) {
    return { title: notSetUpTitle, robots: 'noindex', meta: [] };
  }
  const { search } = page;
  const title = Search.oneLine(search.title) || Search.fallbackTitle(page);
  const description =
    Search.oneLine(search.description) || Search.fallbackDescription(page) || undefined;
  const url = origin ? `${origin}/` : undefined;
  const canonical = search.showInSearch ? url : undefined;
  const described = description === undefined ? [] : [description];
  const image = search.previewImage ? [search.previewImage] : [];
  const meta: ReadonlyArray<MetaTag> = [
    { property: 'og:type', content: 'profile' },
    { property: 'og:title', content: title },
    ...described.map((content) => ({ property: 'og:description', content })),
    ...(url ? [{ property: 'og:url', content: url }] : []),
    ...image.map((content) => ({ property: 'og:image', content })),
    { property: 'og:site_name', content: page.name },
    { property: 'og:locale', content: locale },
    { name: 'twitter:card', content: image.length > 0 ? 'summary_large_image' : 'summary' },
    { name: 'twitter:title', content: title },
    ...described.map((content) => ({ name: 'twitter:description', content })),
    ...image.map((content) => ({ name: 'twitter:image', content })),
  ];
  return {
    title,
    ...(description === undefined ? {} : { description }),
    robots: search.showInSearch ? 'index, follow' : 'noindex, nofollow',
    ...(canonical ? { canonical } : {}),
    ...(url ? { jsonLd: scriptJson(profilePageOf(page, url)) } : {}),
    meta,
  };
}

export function renderHeadTags(head: PageHead): string {
  const parts = [
    `<title>${PublicPageHtml.escapeHtml(head.title)}</title>`,
    head.description === undefined
      ? ''
      : `<meta name="description" content="${PublicPageHtml.escapeHtml(head.description)}">`,
    `<meta name="robots" content="${PublicPageHtml.escapeHtml(head.robots)}">`,
    head.canonical === undefined
      ? ''
      : `<link rel="canonical" href="${PublicPageHtml.escapeHtml(head.canonical)}">`,
    ...head.meta.map((tag) =>
      'property' in tag
        ? `<meta property="${PublicPageHtml.escapeHtml(tag.property)}" content="${PublicPageHtml.escapeHtml(tag.content)}">`
        : `<meta name="${PublicPageHtml.escapeHtml(tag.name)}" content="${PublicPageHtml.escapeHtml(tag.content)}">`,
    ),
    head.jsonLd === undefined ? '' : `<script type="application/ld+json">${head.jsonLd}</script>`,
  ];
  return parts.filter(Boolean).join('');
}
