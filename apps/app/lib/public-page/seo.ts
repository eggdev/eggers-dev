import type { PublicPage } from '@features/public-page/components/public-page-source';

/**
 * What the public page says to search engines and link previews, in its
 * `<head>`. The loader builds it on the server for each request, from the
 * profile alone, so no tag needs a script and no text is invented. The route
 * renders each field as a tag. See docs/contributing/architecture/client.md.
 */

/** The title of the page before the owner writes a name. */
const notSetUpTitle = 'This page is not set up';

/** The longest description, in characters. Search results show about this much. */
const descriptionLength = 155;

/** The language and region of the page, for Open Graph. `<html lang="en">` names the language. */
const locale = 'en_US';

/** One `<meta>` tag: `property` for Open Graph, `name` for the others. */
type MetaTag =
  | { readonly property: string; readonly content: string }
  | { readonly name: string; readonly content: string };

export type PageHead = {
  readonly title: string;
  readonly description?: string;
  /** The value of `<meta name="robots">`. */
  readonly robots: string;
  /** The absolute address of the page, for `<link rel="canonical">`. */
  readonly canonical?: string;
  /** The Open Graph and Twitter tags. */
  readonly meta: ReadonlyArray<MetaTag>;
  /** The JSON-LD of the page, escaped so that it can sit in a `<script>` element. */
  readonly jsonLd?: string;
};

/** The text on one line: each run of white space as one space. */
const oneLine = (text: string) => text.replaceAll(/\s+/gu, ' ').trim();

/**
 * The text on one line, cut at the end of a word to at most `max`
 * characters, with an ellipsis when it was cut.
 */
export function clipped(text: string, max = descriptionLength): string {
  const line = oneLine(text);
  if (line.length <= max) {
    return line;
  }
  const head = line.slice(0, max);
  const wordEnd = head.lastIndexOf(' ');
  const cut = wordEnd > 0 ? head.slice(0, wordEnd) : head.slice(0, max - 1);
  return `${cut.replace(/[\s,.;:!?-]+$/u, '')}…`;
}

/**
 * JSON for a `<script>` element. `<` becomes `\u003c`, so no text can close
 * the element or open a comment. `>`, `&` and the two line separators of
 * JavaScript are escaped too. A JSON parser reads each escape back as the
 * same character.
 */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replaceAll('<', String.raw`\u003c`)
    .replaceAll('>', String.raw`\u003e`)
    .replaceAll('&', String.raw`\u0026`)
    .replaceAll(String.fromCodePoint(0x20_28), String.raw`\u2028`)
    .replaceAll(String.fromCodePoint(0x20_29), String.raw`\u2029`);
}

/**
 * The schema.org `ProfilePage` of the page. Google requires `mainEntity` with
 * a `name`, and recommends `dateModified`, `description` and `sameAs`. The
 * headline is free text such as "Backend engineer who makes payments boring",
 * not a job title, so it is the `disambiguatingDescription` and not
 * `jobTitle`. The place is free text such as "Lisbon, open to remote work",
 * so it maps to no address, and the data leaves it out.
 */
function profilePageOf(page: PublicPage, url: string) {
  const { contact } = page;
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
      ...(page.pitch ? { description: oneLine(page.pitch) } : {}),
      ...(page.headline ? { disambiguatingDescription: page.headline } : {}),
      ...(contact.email ? { email: contact.email } : {}),
      ...(contact.phone ? { telephone: contact.phone } : {}),
      ...(sameAs.length > 0 ? { sameAs } : {}),
    },
  };
}

/**
 * The head of the public page. With no profile, the page says that it is not
 * set up: the head asks search engines not to index it, and holds no address
 * and no preview. With no origin, the head leaves out each absolute address.
 */
export function seoOf(page: PublicPage | null, origin: string | null): PageHead {
  if (!page) {
    return { title: notSetUpTitle, robots: 'noindex', meta: [] };
  }
  const title = page.headline ? `${page.name} · ${page.headline}` : page.name;
  const summary = page.pitch || page.headline;
  const description = summary ? clipped(summary) : undefined;
  const canonical = origin ? `${origin}/` : undefined;
  const described = description === undefined ? [] : [description];
  const meta: ReadonlyArray<MetaTag> = [
    { property: 'og:type', content: 'profile' },
    { property: 'og:title', content: title },
    ...described.map((content) => ({ property: 'og:description', content })),
    ...(canonical ? [{ property: 'og:url', content: canonical }] : []),
    { property: 'og:site_name', content: page.name },
    { property: 'og:locale', content: locale },
    { name: 'twitter:card', content: 'summary' },
    { name: 'twitter:title', content: title },
    ...described.map((content) => ({ name: 'twitter:description', content })),
  ];
  return {
    title,
    ...(description === undefined ? {} : { description }),
    robots: 'index, follow',
    ...(canonical ? { canonical, jsonLd: scriptJson(profilePageOf(page, canonical)) } : {}),
    meta,
  };
}
