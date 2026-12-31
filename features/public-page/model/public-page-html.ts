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
  'inline-flex min-h-6 items-center rounded-control font-sans text-caption text-fg-muted underline decoration-line underline-offset-4 transition-control duration-(--speed-quick) ease-out hover:text-fg hover:decoration-fg pointer-coarse:min-h-11 pointer-coarse:min-w-11 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2';

function renderQuietTopLinks(page: PublicPage): string {
  const contactLinks = ContactList.contactItemsOf(page.contact, false);
  const linkRows = contactLinks.map((item) => {
    const rel = item.rel ? ` rel="${escapeHtml(item.rel)}"` : '';
    return `<li role="listitem"><a href="${escapeHtml(item.href)}"${rel} class="${quietTopLinkClass}">${escapeHtml(item.label)}</a></li>`;
  });
  linkRows.push(
    `<li role="listitem"><a href="/llms.txt" class="${quietTopLinkClass}">Plain text</a></li>`,
    `<li role="listitem"><a href="/references" class="${quietTopLinkClass}">References</a></li>`,
  );
  if (page.resume) {
    linkRows.push(
      `<li role="listitem"><a href="/resume.pdf" class="${quietTopLinkClass}">Resume (PDF)</a></li>`,
    );
  }
  return `<ul role="list" aria-label="Contact details" class="flex flex-wrap items-center gap-x-4 gap-y-1.5 pointer-coarse:gap-y-2">${linkRows.join('')}</ul>`;
}

function renderContactListHtml(page: PublicPage): string {
  const items = ContactList.contactItemsOf(page.contact, page.resume);
  const linkRows = items.map((item) => {
    const rel = item.rel ? ` rel="${escapeHtml(item.rel)}"` : '';
    return `<li role="listitem"><a href="${escapeHtml(item.href)}"${rel} class="${ContactList.contactLinkClass}">${escapeHtml(item.label)}</a></li>`;
  });
  linkRows.push(
    `<li role="listitem"><a href="/references" class="${ContactList.contactLinkClass}">References</a></li>`,
    `<li role="listitem"><a href="/llms.txt" class="${ContactList.contactLinkClass}">Plain text</a></li>`,
  );
  const placeRow = page.contact.place
    ? `<li role="listitem"><span class="inline-flex min-h-6 items-center font-sans text-label font-normal text-fg-muted pointer-coarse:min-h-11">${escapeHtml(page.contact.place)}</span></li>`
    : '';
  return `<ul role="list" aria-label="Contact details" class="flex flex-wrap items-center gap-x-5 gap-y-1.5 pointer-coarse:gap-y-2">${linkRows.join('')}${placeRow}</ul>`;
}

function renderSsrChatShell(page: PublicPage): string {
  const subtitle = page.headline
    ? `<p data-outward-copy="true" class="font-sans text-label text-fg-muted text-pretty">${escapeHtml(page.headline)}</p>`
    : '';
  const chipLabels = ['AI in production', 'Career', 'Check fit', 'Not a fit'];
  const chips = chipLabels
    .map(
      (label) =>
        `<div class="flex min-h-8 items-center justify-center rounded-control border border-line px-3 py-1 font-sans text-caption text-fg pointer-coarse:min-h-11">${escapeHtml(label)}</div>`,
    )
    .join('');
  return `<div data-ssr-chat-shell="true" class="@container flex flex-1 flex-col justify-between gap-8 pb-6 @md:gap-10"><div class="flex flex-1 flex-col items-center justify-center gap-5 py-6 @md:py-12"><div class="flex flex-col items-center gap-1.5 text-center"><h2 class="font-sans text-heading font-semibold tracking-heading text-fg text-balance">Ask ${escapeHtml(page.first)} anything.</h2>${subtitle}</div><div aria-hidden="true" class="flex w-full flex-col gap-1.5"><span class="text-caption text-fg-muted">Question or job description</span><div class="flex min-h-[7.125rem] w-full flex-col justify-between gap-3 rounded-surface border border-line bg-surface px-4 pt-3.5 pb-2.5"><span class="font-sans text-label text-fg-muted">Ask a question or paste a job description…</span><div class="flex items-center justify-end"><span class="inline-flex min-h-8 items-center justify-center rounded-control bg-disabled px-3 py-1 font-sans text-caption text-disabled-fg">Ask</span></div></div></div><div aria-hidden="true" class="grid w-full grid-cols-2 gap-2.5 @md:flex @md:w-auto @md:flex-wrap @md:justify-center @md:gap-2">${chips}</div></div><p class="text-center font-sans text-caption text-fg-muted">AI answering from public work only</p></div>`;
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
  const headerClass = `relative z-10 ${writing ? wide : narrow} flex shrink-0 flex-wrap ${writing ? 'items-center' : 'items-baseline'} justify-between gap-x-6 gap-y-2 px-5 pt-4 pb-3 desktop:pt-6 desktop:pb-4 [@media(max-height:30rem)]:py-1`;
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
  const chatHeader = writing
    ? `<header class="relative z-10 ${wide} grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 pt-4 pb-3 desktop:flex desktop:flex-wrap desktop:justify-between desktop:gap-x-6 desktop:pt-6 desktop:pb-4 [@media(max-height:30rem)]:py-1"><h1 class="col-start-1 row-start-1 flex min-h-11 items-center self-start justify-self-start font-sans text-label font-semibold tracking-tight text-fg">${escapeHtml(page.name)}</h1>${writing.menu}<div class="col-span-2 row-start-2 desktop:w-auto [@media(max-height:30rem)]:max-h-12 [@media(max-height:30rem)]:overflow-y-auto">${topLinks}</div></header>`
    : `<header class="${headerClass}"><h1 class="font-sans text-label font-semibold tracking-tight text-fg">${escapeHtml(page.name)}</h1><div class="[@media(max-height:30rem)]:max-h-12 [@media(max-height:30rem)]:overflow-y-auto">${topLinks}</div></header>`;
  const main = `<main id="public-chat-scroll" tabindex="0" class="${scrollArea} flex flex-col [@media(min-height:30rem)]:scroll-pb-32"><div id="public-chat-root" class="flex flex-1 flex-col">${renderSsrChatShell(page)}</div></main>`;
  return renderHomeLayout(main, chatHeader, writing);
}
