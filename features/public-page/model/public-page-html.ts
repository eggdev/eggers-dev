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
    ? `<li role="listitem"><span class="font-sans text-label font-normal text-fg-muted pointer-coarse:py-3">${escapeHtml(page.contact.place)}</span></li>`
    : '';
  return `<ul role="list" aria-label="Contact details" class="flex flex-wrap gap-x-5 gap-y-1 pointer-coarse:gap-y-0">${linkRows.join('')}${placeRow}</ul>`;
}

/**
 * Pure server-side HTML renderer for the public page body.
 * Renders semantic HTML immediately with zero React and zero client JS needed
 * for the profile itself; when `page.chat` is true, `#public-chat-root` hosts
 * the lightweight Effect UI chat island.
 */
export function renderPublicPageBodyHtml(page: PublicPage | null): string {
  if (!page) {
    return `<div class="min-h-dvh bg-bg"><main class="mx-auto flex w-full max-w-xl flex-1 flex-col px-5 pt-12 pb-8 desktop:pt-24"><div class="flex flex-col gap-2"><h1 class="font-sans text-heading font-semibold tracking-heading text-fg text-balance">This page is not set up</h1><p class="font-sans text-body text-fg-muted text-pretty">The owner has not written a profile yet, so there is nothing to show or to ask about. Come back later.</p></div></main></div>`;
  }
  const chatPlaceholder = page.chat
    ? `<div id="public-chat-root"><section class="flex flex-col gap-6 border-t border-line pt-10"><div class="flex flex-col gap-1"><h2 class="font-sans text-title font-semibold tracking-tight text-fg">Ask about ${escapeHtml(page.first)}’s work</h2><p class="font-sans text-caption text-fg-muted text-pretty">An AI answers as ${escapeHtml(page.first)}, from what ${escapeHtml(page.first)} has shared. It can be wrong.</p></div></section></div>`
    : '';
  const contact = renderContactListHtml(page);
  const headline = page.headline
    ? `<p class="font-sans text-body text-fg-muted text-pretty">${escapeHtml(page.headline)}</p>`
    : '';
  const pitch = page.pitch
    ? `<p class="max-w-lg font-sans text-body text-fg text-pretty">${escapeHtml(page.pitch)}</p>`
    : '';
  return `<div class="min-h-dvh bg-bg"><main class="mx-auto flex w-full max-w-xl flex-1 flex-col gap-12 px-5 pt-12 pb-8 desktop:pt-24"><div class="flex flex-col gap-5"><div class="flex flex-col gap-2"><h1 class="font-sans text-heading font-semibold tracking-heading text-fg text-balance">${escapeHtml(page.name)}</h1>${headline}</div>${contact}${pitch}</div>${chatPlaceholder}</main></div>`;
}
