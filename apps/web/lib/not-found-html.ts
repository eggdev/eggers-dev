const htmlEntities: Readonly<globalThis.Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const escapeAttr = (value: string): string =>
  value.replaceAll(/[&<>"']/gu, (ch) => htmlEntities[ch] ?? ch);

export function renderNotFoundHtml(styles: ReadonlyArray<string> = []): string {
  const styleTags = styles
    .map((href) => `<link rel="stylesheet" href="${escapeAttr(href)}">`)
    .join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="color-scheme" content="light dark"><meta name="robots" content="noindex, nofollow"><title>Not found</title>${styleTags}</head><body class="bg-bg text-fg"><div class="public-spotlight min-h-dvh bg-bg text-fg"><main class="mx-auto min-h-dvh w-full max-w-xl px-5 pt-6 pb-12 desktop:pt-12"><a class="mb-6 inline-flex min-h-11 items-center py-2 rounded-control underline decoration-line-strong underline-offset-4 hover:decoration-fg focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-2" href="/">Home</a><h1 class="font-sans text-heading font-semibold tracking-heading text-balance">Page not found</h1><p class="mt-3 text-fg-muted">This page is missing or moved.</p></main></div></body></html>`;
}
