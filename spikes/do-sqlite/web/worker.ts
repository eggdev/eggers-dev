/**
 * The web Worker of the spike. It reads the API through a service binding to
 * the `Internal` entrypoint: no public host name, and no second TLS hop.
 */
type Env = { readonly API: Fetcher };

export default {
  async fetch(request, env) {
    const visitor = request.headers.get('cf-connecting-ip') ?? '203.0.113.7';
    const answer = await env.API.fetch('http://api/public/visitor', {
      headers: { 'x-visitor-address': visitor },
    });
    return Response.json({ from: 'web', api: await answer.json() });
  },
} satisfies ExportedHandler<Env>;
