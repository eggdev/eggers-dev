/**
 * The one binding of the web Worker that `lib/public-page/read-public.ts`
 * reads: the service binding `API` of `wrangler.jsonc`. The app does not load
 * `@cloudflare/workers-types`, whose globals clash with the DOM library.
 */
declare module 'cloudflare:workers' {
  export const env: {
    readonly API?: { readonly fetch: (input: URL, init: RequestInit) => Promise<Response> };
  };
}
