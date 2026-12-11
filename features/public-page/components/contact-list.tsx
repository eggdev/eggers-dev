import type { Contact } from '@features/public-page/components/public-page-source';
import { cn, focusRing } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import type { ComponentType } from 'react';
import { Platform, View } from 'react-native';

/** An address outside the app: an email, a phone number or a web page. */
type ContactHref = `mailto:${string}` | `tel:${string}` | `https://${string}` | `http://${string}`;

/** The router's link, which the app passes in. Only the app may import the router. */
export type ContactLink = ComponentType<{
  readonly href: ContactHref | '/resume.pdf';
  /** `me noopener` on a link to another profile of the owner. */
  readonly rel?: string;
  readonly className: string;
  readonly children: string;
}>;

/** A contact link: underlined text, with a 44 px target on a touch screen. */
const contactLink = cn(
  'rounded-control font-sans text-label text-fg underline decoration-line-strong underline-offset-4 active:text-fg-muted',
  Platform.select({
    web: 'transition-control duration-(--speed-quick) ease-out pointer-coarse:py-3 hover:decoration-fg',
  }),
  focusRing,
);

/** A web address as a link target, or undefined when it is not one. The loader sends only web addresses. */
function webHref(url: string): ContactHref | undefined {
  if (url.startsWith('https://')) {
    return `https://${url.slice('https://'.length)}`;
  }
  return url.startsWith('http://') ? `http://${url.slice('http://'.length)}` : undefined;
}

/** A phone number as a `tel:` address: its digits, with a leading `+`. */
const dialable = (phone: string) => phone.replaceAll(/[^\d+]/gu, '');

/**
 * `rel` of a link to another profile of the owner. `me` tells a search engine
 * and a site such as Mastodon that the same person owns both pages.
 */
const profileRel = 'me noopener';

/** The contact details, each a real link. The loader leaves out an empty field. */
export function ContactList({
  contact,
  resume = false,
  Link,
}: {
  readonly contact: Contact;
  readonly resume?: boolean;
  readonly Link: ContactLink;
}) {
  const links: Array<{ label: string; href: ContactHref; rel?: string }> = [
    ...(contact.email ? [{ label: contact.email, href: `mailto:${contact.email}` as const }] : []),
    ...(contact.phone
      ? [{ label: contact.phone, href: `tel:${dialable(contact.phone)}` as const }]
      : []),
    ...(contact.links ?? []).flatMap((link) => {
      const href = webHref(link.url);
      return href ? [{ label: link.label, href, rel: profileRel }] : [];
    }),
  ];
  return (
    <View
      role="list"
      aria-label="Contact details"
      className="flex-row flex-wrap gap-x-5 gap-y-1 pointer-coarse:gap-y-0"
    >
      {links.map((link) => (
        <View key={link.label} role="listitem">
          <Link href={link.href} rel={link.rel} className={contactLink}>
            {link.label}
          </Link>
        </View>
      ))}
      {resume ? (
        <View role="listitem">
          <Link href="/resume.pdf" className={cn(contactLink, 'inline-flex min-h-11 items-center')}>
            Resume (PDF)
          </Link>
        </View>
      ) : null}
      {contact.place ? (
        <View role="listitem">
          <Text variant="label" tone="muted" className="font-normal pointer-coarse:py-3">
            {contact.place}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
