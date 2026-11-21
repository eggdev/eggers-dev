import type { ContactLink } from '@features/public-page/components/contact-list';
import type { PublicPage } from '@features/public-page/components/public-page-source';
import { PublicPageScreen } from '@features/public-page/screens/public-page-screen';
import { Head, Link, setResponseHeaders, useLoader } from 'one';
import type { ComponentProps } from 'react';

import { askPublicChat, readPublicPage } from '@/lib/public-page/source';

/**
 * The public page, at `/`. The `+ssr` suffix renders it on the server for
 * each request, so a profile edit shows on the next load. The root layout
 * lists it as a public route, so it renders with no boot gate and no sync.
 * See docs/contributing/decisions/0008-render-the-public-page-on-each-request.md.
 */
export async function loader({ request }: { readonly request?: Request }) {
  // No shared cache holds the page, so the next request reads the profile again.
  await setResponseHeaders((headers) => {
    headers.set('Cache-Control', 'private, no-cache');
  });
  // One reads a null loader result as no result, and fetches it again in the
  // browser, so the page travels inside an object.
  return { page: await readPublicPage(request) };
}

/** One's link, for the contact details. */
function ContactAnchor({ href, className, children }: ComponentProps<ContactLink>) {
  return (
    <Link href={href} className={className}>
      {children}
    </Link>
  );
}

/** The title of the page: the owner's name and headline. */
function titleOf(page: PublicPage | null) {
  if (!page) {
    return 'This page is not set up';
  }
  return page.headline ? `${page.name} · ${page.headline}` : page.name;
}

export default function PublicPageRoute() {
  const { page } = useLoader(loader);
  return (
    <>
      <Head>
        <title>{titleOf(page)}</title>
        <meta name="description" content={page?.pitch || titleOf(page)} />
      </Head>
      <PublicPageScreen page={page} ask={askPublicChat} Link={ContactAnchor} />
    </>
  );
}
