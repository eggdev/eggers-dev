import * as PublicPageHtml from '@features/public-page/model/public-page-html';
import type { PublicReferencesPage } from '@features/public-page/model/public-references-screen';

const quietTopLinkClass =
  'inline-flex items-center rounded-control font-sans text-caption text-fg-muted underline decoration-line underline-offset-4 transition-control duration-(--speed-quick) ease-out hover:text-fg hover:decoration-fg pointer-coarse:min-h-11 pointer-coarse:min-w-11 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2';

/**
 * Pure server-side HTML renderer for `/references`.
 * Renders ONLY each reference's name, title, and employer (escaped) with zero
 * private contact details anywhere in the DOM. `#public-references-root`
 * hydrates the interactive introduction request form island.
 */
export function renderPublicReferencesBodyHtml(page: PublicReferencesPage): string {
  const { escapeHtml } = PublicPageHtml;
  const rows =
    page.references.length === 0
      ? `<p class="font-sans text-body text-fg-muted text-pretty">No references are listed yet.</p>`
      : `<ul role="list" aria-label="Work references" class="flex flex-col divide-y divide-line border-t border-b border-line">${page.references
          .map(
            (ref) =>
              `<li role="listitem" class="flex flex-col gap-1 py-4"><p class="font-sans text-body font-medium text-fg">${escapeHtml(ref.name)}</p><p class="font-sans text-label text-fg-muted">${escapeHtml(ref.title)}</p><p class="font-sans text-caption text-fg-muted">${escapeHtml(ref.employer)}</p></li>`,
          )
          .join('')}</ul>`;

  return `<div class="public-spotlight flex min-h-dvh flex-col bg-bg text-fg"><header class="mx-auto flex w-full max-w-xl flex-wrap items-baseline justify-between gap-x-6 gap-y-2 px-5 pt-6 pb-4"><a href="/" class="${quietTopLinkClass}">${escapeHtml(page.ownerName)}</a><ul role="list" aria-label="Navigation" class="flex flex-wrap items-center gap-x-4 gap-y-1 pointer-coarse:gap-y-0"><li role="listitem"><a href="/" class="${quietTopLinkClass}">Home</a></li></ul></header><main class="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-5 pt-6 pb-12"><div class="flex flex-col gap-2"><h1 class="font-sans text-heading font-semibold tracking-heading text-fg text-balance">References</h1><p class="font-sans text-body text-fg-muted text-pretty">Request an introduction to a former colleague. ${escapeHtml(page.ownerFirst)} reviews each request before sending an introduction.</p></div><div id="public-references-root" class="flex flex-col gap-6">${rows}</div></main></div>`;
}
