import * as ContactList from '@features/public-page/model/contact-list';
import type { PublicPage } from '@features/public-page/model/public-page-source';

const htmlEntities: globalThis.Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const escapeHtml = (value: string): string =>
  value.replaceAll(/[&<>"']/gu, (ch) => htmlEntities[ch] ?? ch);

const quietTopLinkClass =
  'inline-flex items-center rounded-control font-sans text-caption text-fg-muted underline decoration-line underline-offset-4 transition-control duration-(--speed-quick) ease-out hover:text-fg hover:decoration-fg pointer-coarse:min-h-11 pointer-coarse:min-w-11 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2';

function renderQuietTopLinks(page: PublicPage): string {
  const items = ContactList.contactItemsOf(page.contact, page.resume);
  const linkRows = items.map((item) => {
    const rel = item.rel ? ` rel="${escapeHtml(item.rel)}"` : '';
    return `<li role="listitem"><a href="${escapeHtml(item.href)}"${rel} class="${quietTopLinkClass}">${escapeHtml(item.label)}</a></li>`;
  });
  linkRows.push(
    `<li role="listitem"><a href="/references" class="${quietTopLinkClass}">References</a></li>`,
    `<li role="listitem"><a href="/llms.txt" class="${quietTopLinkClass}">Plain text</a></li>`,
  );
  return `<ul role="list" aria-label="Contact details" class="flex flex-wrap items-center gap-x-4 gap-y-1 pointer-coarse:gap-y-0">${linkRows.join('')}</ul>`;
}

function renderContactListHtml(page: PublicPage): string {
  const items = ContactList.contactItemsOf(page.contact, page.resume);
  if (items.length === 0 && !page.contact.place) {
    return '';
  }
  const linkRows = items.map((item) => {
    const rel = item.rel ? ` rel="${escapeHtml(item.rel)}"` : '';
    return `<li role="listitem"><a href="${escapeHtml(item.href)}"${rel} class="${ContactList.contactLinkClass}">${escapeHtml(item.label)}</a></li>`;
  });
  const placeRow = page.contact.place
    ? `<li role="listitem"><span class="inline-flex items-center font-sans text-label font-normal text-fg-muted pointer-coarse:min-h-11">${escapeHtml(page.contact.place)}</span></li>`
    : '';
  return `<ul role="list" aria-label="Contact details" class="flex flex-wrap items-center gap-x-5 gap-y-1 pointer-coarse:gap-y-0">${linkRows.join('')}${placeRow}</ul>`;
}

type WritingNavigation = {
  readonly menu: string;
  readonly rail: string;
};

const pageShell = 'public-spotlight flex h-dvh flex-col overflow-clip contain-paint bg-bg text-fg';
const narrow = 'mx-auto w-full max-w-xl';
const wide = 'mx-auto w-full max-w-4xl';
const scrollArea =
  '-mx-1 min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-y-contain px-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus';
const profileMain = `${scrollArea} flex w-full flex-col gap-12 pt-12 pb-8 desktop:pt-24`;

function renderHomeLayout(
  main: string,
  header: string,
  writing: WritingNavigation | undefined,
): string {
  const content = writing
    ? `<div class="${wide} flex min-h-0 flex-1 flex-col gap-8 px-5 desktop:grid desktop:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] desktop:grid-rows-[minmax(0,1fr)]">${main}${writing.rail}</div>`
    : `<div class="${narrow} flex min-h-0 flex-1 flex-col px-5">${main}</div>`;
  return `<div class="${pageShell}">${header}${content}</div>`;
}

/** Server markup for the profile and the optional Spotlight chat mount. */
export function renderPublicPageBodyHtml(
  page: PublicPage | null,
  writing?: WritingNavigation,
): string {
  const headerClass = `relative z-10 ${writing ? wide : narrow} flex shrink-0 flex-wrap ${writing ? 'items-center' : 'items-baseline'} justify-between gap-x-6 gap-y-2 px-5 pt-6 pb-4 [@media(max-height:30rem)]:py-1`;
  const writingHeader = writing
    ? `<header class="${headerClass} desktop:hidden">${writing.menu}</header>`
    : '';
  if (!page) {
    if (writing) {
      const main = `<main tabindex="0" class="${profileMain}"><h1 class="font-sans text-heading font-semibold tracking-heading text-fg">Eggers.dev</h1></main>`;
      return renderHomeLayout(main, writingHeader, writing);
    }
    const main = `<main tabindex="0" class="${profileMain}"><div class="flex flex-col gap-2"><h1 class="font-sans text-heading font-semibold tracking-heading text-fg text-balance">This page is not set up</h1><p class="font-sans text-body text-fg-muted text-pretty">The owner has not written a profile yet, so there is nothing to show or to ask about. Come back later.</p></div></main>`;
    return renderHomeLayout(main, writingHeader, writing);
  }
  if (!page.chat) {
    const contact = renderContactListHtml(page);
    const headline = page.headline
      ? `<p data-outward-copy="true" class="font-sans text-body text-fg-muted text-pretty">${escapeHtml(page.headline)}</p>`
      : '';
    const pitch = page.pitch
      ? `<p data-outward-copy="true" class="font-sans text-body text-fg text-pretty">${escapeHtml(page.pitch)}</p>`
      : '';
    const main = `<main tabindex="0" class="${profileMain}"><div class="flex flex-col gap-5"><div class="flex flex-col gap-2"><h1 class="font-sans text-heading font-semibold tracking-heading text-fg text-balance">${escapeHtml(page.name)}</h1>${headline}</div>${contact}${pitch}</div></main>`;
    return renderHomeLayout(main, writingHeader, writing);
  }
  const topLinks = renderQuietTopLinks(page);
  const subtitle = page.headline
    ? `<p data-outward-copy="true" class="font-sans text-label text-fg-muted text-pretty">${escapeHtml(page.headline)}</p>`
    : '';
  const chatHeader = `<header class="${headerClass}"><h1 class="font-sans text-label font-semibold tracking-tight text-fg">${escapeHtml(page.name)}</h1>${writing?.menu ?? ''}<div class="${writing ? 'w-full desktop:w-auto' : ''} [@media(max-height:30rem)]:max-h-12 [@media(max-height:30rem)]:overflow-y-auto">${topLinks}</div></header>`;
  const main = `<main id="public-chat-scroll" tabindex="0" class="${scrollArea} flex flex-col [@media(min-height:30rem)]:scroll-pb-32"><div id="public-chat-root" class="flex flex-1 flex-col"><div class="flex flex-1 flex-col items-center justify-center gap-5 py-16 text-center"><div class="flex flex-col gap-1.5"><h2 class="font-sans text-heading font-semibold tracking-heading text-fg text-balance">Ask ${escapeHtml(page.first)} anything.</h2>${subtitle}</div></div><p class="pb-6 text-center font-sans text-caption text-fg-muted">AI answering from public work only</p></div></main>`;
  return renderHomeLayout(main, chatHeader, writing);
}
