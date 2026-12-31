import * as PublicPageHtml from '@features/public-page/model/public-page-html';
import { parseMarkdown } from '@repo/writing/contract/markdown';
import type { MarkdownBlock, MarkdownInline } from '@repo/writing/contract/markdown';

import * as Writing from '@/lib/public-page/writing-data';
import type { WritingArticle, WritingSummary } from '@/lib/public-page/writing-data';

const focus =
  'rounded-control focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2';
const linked = `underline decoration-line-strong underline-offset-4 hover:decoration-fg ${focus}`;
const inlineLink = `${linked} pointer-coarse:my-1 pointer-coarse:mr-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:min-w-11 pointer-coarse:items-center`;
const navigationLink = `inline-flex min-h-11 items-center py-2 wrap-anywhere ${linked}`;
const heading = 'font-sans text-heading font-semibold tracking-heading text-balance';
const page = 'mx-auto min-h-dvh w-full max-w-xl px-5 pt-6 pb-12 desktop:pt-12';
const hamburger =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" class="group-open:hidden"><path d="M4 6h16M4 12h16M4 18h16"/></svg>';
const close =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" class="hidden group-open:block"><path d="m6 6 12 12M6 18 18 6"/></svg>';

function writingNav(posts: ReadonlyArray<WritingSummary>): string {
  const links = posts
    .map(
      ({ slug, title }) =>
        `<li><a class="${navigationLink}" href="${Writing.articlePath(slug)}">${PublicPageHtml.escapeHtml(title)}</a></li>`,
    )
    .join('');
  return `<nav aria-label="Writing"><h2 class="font-sans text-heading font-semibold tracking-heading">Writing</h2><ul role="list" class="mt-2 flex flex-col gap-2">${links}</ul><a class="mt-2 ${navigationLink}" href="/writing">All writing</a></nav>`;
}

export function homeWriting(
  posts: ReadonlyArray<WritingSummary>,
  options: { readonly chat?: boolean } = {},
) {
  if (posts.length === 0) {
    return;
  }
  const nav = writingNav(posts);
  const railPad = options.chat ? 'pt-6' : 'pt-12 desktop:pt-24';
  return {
    menu: `<details class="group col-span-2 col-start-1 row-start-1 w-full desktop:hidden"><summary class="ml-auto flex size-11 cursor-pointer list-none items-center justify-center [&::-webkit-details-marker]:hidden ${focus}"><span class="sr-only">Writing menu</span>${hamburger}${close}</summary><div class="mt-2 [@media(max-height:30rem)]:mt-0 max-h-[min(50dvh,calc(100dvh-3.5rem))] overflow-y-auto overscroll-y-contain rounded-surface border border-line bg-surface px-5 py-4">${nav}</div></details>`,
    rail: `<aside class="hidden min-h-0 min-w-0 overflow-y-auto overscroll-y-contain px-1 ${railPad} pb-4 desktop:block">${nav}</aside>`,
  };
}

const dateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  dateStyle: 'medium',
});
const published = (date: string) =>
  `<time class="font-sans text-caption text-fg-muted tabular-nums" datetime="${PublicPageHtml.escapeHtml(date)}">${dateFormatter.format(new Date(date))}</time>`;

const backLink = (href: string, label: string) =>
  `<a class="mb-6 ${navigationLink}" href="${href}">${label}</a>`;

const summaryOf = (text: string) =>
  text ? `<p class="mt-2 text-fg-muted text-pretty">${PublicPageHtml.escapeHtml(text)}</p>` : '';

export function archiveBody(posts: ReadonlyArray<WritingSummary>): string {
  const list = posts
    .map(
      (post) =>
        `<li class="py-4"><h2 class="font-sans text-label font-semibold"><a class="${navigationLink}" href="${Writing.articlePath(post.slug)}">${PublicPageHtml.escapeHtml(post.title)}</a></h2>${summaryOf(post.summary)}<div class="mt-2">${published(post.publishedAt)}</div></li>`,
    )
    .join('');
  return `<div class="public-spotlight bg-bg text-fg"><main class="${page}">${backLink('/', 'Home')}<h1 class="${heading}">Writing</h1>${
    list
      ? `<ul role="list" class="mt-4 divide-y divide-line">${list}</ul>`
      : '<p class="mt-4 text-fg-muted">No posts have been published yet.</p>'
  }</main></div>`;
}

function inlineHtml(node: MarkdownInline): string {
  if (node.kind === 'text') {
    return PublicPageHtml.escapeHtml(node.text);
  }
  if (node.kind === 'code') {
    return `<code class="rounded-control bg-surface-raised px-1 font-mono text-caption">${PublicPageHtml.escapeHtml(node.text)}</code>`;
  }
  if (node.kind === 'link') {
    return `<a class="${inlineLink}" href="${PublicPageHtml.escapeHtml(node.href)}">${node.children.map(inlineHtml).join('')}</a>`;
  }
  if (node.kind === 'break') {
    return '<br>';
  }
  const tag = node.kind === 'emphasis' ? 'em' : 'strong';
  return `<${tag}>${node.children.map(inlineHtml).join('')}</${tag}>`;
}

function blockHtml(block: MarkdownBlock): string {
  if (block.kind === 'paragraph') {
    return `<p>${block.children.map(inlineHtml).join('')}</p>`;
  }
  if (block.kind === 'heading') {
    const tag = `h${block.level}`;
    return `<${tag} class="mt-3 font-sans text-label font-semibold">${block.children.map(inlineHtml).join('')}</${tag}>`;
  }
  if (block.kind === 'code') {
    return `<pre class="overflow-x-auto rounded-surface bg-surface-raised p-4 font-mono text-caption"><code>${PublicPageHtml.escapeHtml(block.text)}</code></pre>`;
  }
  if (block.kind === 'quote') {
    return `<blockquote class="space-y-3 border-l border-line-strong pl-4 text-fg-muted">${block.children.map(blockHtml).join('')}</blockquote>`;
  }
  if (block.kind === 'list') {
    const tag = block.ordered ? 'ol' : 'ul';
    const style = block.ordered ? 'list-decimal' : 'list-disc';
    const start = block.ordered && block.start !== 1 ? ` start="${block.start}"` : '';
    return `<${tag}${start} class="${style} space-y-2 pl-5">${block.items.map((item) => `<li class="space-y-2">${item.map(blockHtml).join('')}</li>`).join('')}</${tag}>`;
  }
  return '<hr class="border-line">';
}

export function articleBody(post: WritingArticle): string {
  return `<div class="public-spotlight bg-bg text-fg"><main class="${page}">${backLink('/writing', 'All writing')}<article><header><h1 class="${heading}">${PublicPageHtml.escapeHtml(post.title)}</h1>${summaryOf(post.summary)}<div class="mt-3">${published(post.publishedAt)}</div></header><div class="mt-8 space-y-4 font-sans text-body wrap-anywhere">${parseMarkdown(post.body).map(blockHtml).join('')}</div></article><footer class="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line pt-6"><a class="${navigationLink}" href="/writing">All writing</a><a class="${navigationLink}" href="/">Home</a></footer></main></div>`;
}

export function writingError(status: 404 | 503) {
  const title = status === 404 ? 'Post not found' : 'Writing is temporarily unavailable';
  const description =
    status === 404 ? 'This post is missing or unpublished.' : 'Try again in a minute.';
  return {
    title,
    body: `<div class="public-spotlight bg-bg text-fg"><main class="${page}">${backLink(status === 404 ? '/writing' : '/', status === 404 ? 'All writing' : 'Home')}<h1 class="${heading}">${title}</h1><p class="mt-3 text-fg-muted">${description}</p></main></div>`,
  };
}
