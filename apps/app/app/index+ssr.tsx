import type { ContactLink } from '@features/public-page/components/contact-list';
import { PublicPageScreen } from '@features/public-page/screens/public-page-screen';
import { Head, Link, setResponseHeaders, useLoader } from 'one';
import type { ComponentProps } from 'react';
import { Platform } from 'react-native';

import { askPublicChat } from '@/lib/public-page/ask-public-chat';
import { seoOf } from '@/lib/public-page/seo';
import type { PageHead } from '@/lib/public-page/seo';
import { siteOrigin } from '@/lib/public-page/site-origin';
import { readPublicPage } from '@/lib/public-page/source';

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
  // browser, so the page travels inside an object. The head is built here, on
  // the server, so its code stays out of the first screen of the browser.
  const page = await readPublicPage(request);
  return { page, head: seoOf(page, siteOrigin(request)) };
}

/** One's link, for the contact details. */
function ContactAnchor({ href, rel, className, children }: ComponentProps<ContactLink>) {
  if (href === '/resume.pdf') {
    return Platform.OS === 'web' ? (
      <a href={href} className={className}>
        {children}
      </a>
    ) : null;
  }
  return (
    <Link href={href} rel={rel} className={className}>
      {children}
    </Link>
  );
}

/**
 * The tags that search engines and link previews read. React moves each
 * `<title>`, `<meta>` and `<link>` into `<head>`. The JSON-LD stays where it
 * is, in the body, where search engines read it too.
 */
function PageHeadTags({ head }: { readonly head: PageHead }) {
  return (
    <>
      <Head>
        <title>{head.title}</title>
        {head.description === undefined ? null : (
          <meta name="description" content={head.description} />
        )}
        <meta name="robots" content={head.robots} />
        {head.canonical === undefined ? null : <link rel="canonical" href={head.canonical} />}
        {head.meta.map((tag) =>
          'property' in tag ? (
            <meta key={tag.property} property={tag.property} content={tag.content} />
          ) : (
            <meta key={tag.name} name={tag.name} content={tag.content} />
          ),
        )}
      </Head>
      {head.jsonLd === undefined ? null : (
        // The loader escapes each `<` of the JSON, so no profile text can close the element.
        <script type="application/ld+json">{head.jsonLd}</script>
      )}
    </>
  );
}

export default function PublicPageRoute() {
  const { page, head } = useLoader(loader);
  return (
    <>
      <PageHeadTags head={head} />
      <PublicPageScreen page={page} ask={askPublicChat} Link={ContactAnchor} />
    </>
  );
}
