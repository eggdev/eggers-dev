import * as Search from '@repo/profile/contract/search';

import * as Seo from '@/lib/public-page/seo';
import type { PageHead } from '@/lib/public-page/seo';
import * as Writing from '@/lib/public-page/writing-data';
import type { WritingArticle } from '@/lib/public-page/writing-data';

function previewImage(value: string): string | undefined {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  return url?.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
}

export function articleHead(post: WritingArticle, origin: string | null): PageHead {
  const title = Search.oneLine(post.searchTitle) || Search.oneLine(post.title);
  const description = Search.oneLine(post.searchDescription) || Search.oneLine(post.summary);
  const image = previewImage(post.previewImage);
  const url = origin ? `${origin}${Writing.articlePath(post.slug)}` : undefined;
  return {
    title,
    ...(description ? { description } : {}),
    robots: post.showInSearch ? 'index, follow' : 'noindex, nofollow',
    ...(url ? { canonical: url } : {}),
    meta: [
      { property: 'og:type', content: 'article' },
      { property: 'og:title', content: title },
      ...(description ? [{ property: 'og:description', content: description }] : []),
      ...(url ? [{ property: 'og:url', content: url }] : []),
      ...(image ? [{ property: 'og:image', content: image }] : []),
      { property: 'article:published_time', content: post.publishedAt },
      { property: 'article:modified_time', content: post.updatedAt },
      { name: 'twitter:card', content: image ? 'summary_large_image' : 'summary' },
      { name: 'twitter:title', content: title },
      ...(description ? [{ name: 'twitter:description', content: description }] : []),
      ...(image ? [{ name: 'twitter:image', content: image }] : []),
    ],
    jsonLd: Seo.scriptJson({
      '@context': 'https://schema.org',
      '@type': 'BlogPosting',
      headline: post.title,
      ...(description ? { description } : {}),
      ...(url ? { url, mainEntityOfPage: url } : {}),
      ...(image ? { image } : {}),
      datePublished: post.publishedAt,
      dateModified: post.updatedAt,
    }),
  };
}
