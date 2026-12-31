import type { Contact } from '@features/public-page/model/public-page-source';
import type { Html } from 'effect/ui/html';

type ContactHref = `mailto:${string}` | `tel:${string}` | `https://${string}` | `http://${string}`;

export type ContactItem = {
  readonly label: string;
  readonly href: ContactHref | '/resume.pdf';
  readonly rel?: string;
};

export const contactLinkClass =
  'inline-flex min-h-6 items-center rounded-control font-sans text-label text-fg underline decoration-line-strong underline-offset-4 transition-control duration-(--speed-quick) ease-out hover:decoration-fg active:text-fg-muted pointer-coarse:min-h-11 pointer-coarse:min-w-11 focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2';

function webHref(url: string): ContactHref | undefined {
  if (url.startsWith('https://')) {
    return `https://${url.slice('https://'.length)}`;
  }
  return url.startsWith('http://') ? `http://${url.slice('http://'.length)}` : undefined;
}

const dialable = (phone: string) => phone.replaceAll(/[^\d+]/gu, '');
const profileRel = 'me noopener';

export function contactItemsOf(contact: Contact, resume = false): ReadonlyArray<ContactItem> {
  const links: ContactItem[] = [
    ...(contact.email ? [{ label: contact.email, href: `mailto:${contact.email}` as const }] : []),
    ...(contact.phone
      ? [{ label: contact.phone, href: `tel:${dialable(contact.phone)}` as const }]
      : []),
    ...(contact.links ?? []).flatMap((link) => {
      const href = webHref(link.url);
      return href ? [{ label: link.label, href, rel: profileRel }] : [];
    }),
  ];
  return resume ? [...links, { label: 'Resume (PDF)', href: '/resume.pdf' }] : links;
}

/** Effect UI contact details list for interactive islands (such as unknown chat answers). */
export function contactList<M>(
  h: Html.H<M>,
  options: { readonly contact: Contact; readonly resume?: boolean },
) {
  const items = contactItemsOf(options.contact, options.resume ?? false);
  return h.div
    .attrs({ role: 'list', 'aria-label': 'Contact details' })
    .class('flex flex-wrap items-center gap-x-5 gap-y-1.5 pointer-coarse:gap-y-2')
    .children(
      items.map((item) =>
        h.div
          .key(item.label)
          .attrs({ role: 'listitem' })
          .children(
            h.a
              .attrs({ href: item.href, rel: item.rel })
              .class(contactLinkClass)
              .children(item.label),
          ),
      ),
      options.contact.place
        ? h.div
            .key('place')
            .attrs({ role: 'listitem' })
            .children(
              h.span
                .class(
                  'inline-flex items-center font-sans text-label font-normal text-fg-muted pointer-coarse:min-h-11',
                )
                .children(options.contact.place),
            )
        : undefined,
    );
}
