/**
 * The address of the public page. A link to it, such as "View public page"
 * in the studio, reads it from here.
 */
export const publicPageHref = '/';

export type PublicPageHref = typeof publicPageHref;

/**
 * The one way into the public page. It needs nothing first: the server
 * renders the page for each request.
 * See docs/principles/one-gate-per-feature.md.
 */
export function openPublicPage(navigate: (href: PublicPageHref) => void) {
  navigate(publicPageHref);
}
