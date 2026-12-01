import { WorkerEntrypoint } from 'cloudflare:workers';

import type { Env } from './space';

export { Space } from './space';

/** The one Durable Object: the owner's space. */
const space = (env: Env) => env.SPACE.getByName('owner');

/**
 * The request that the Durable Object gets. `x-visitor-address` is the
 * address that the caller vouches for, never a value a browser sent, and the
 * actor header of the spike is set here too.
 */
function forwarded(request: Request, visitor: string | null) {
  const copy = new Request(request);
  copy.headers.set('x-spike-user', 'owner');
  if (visitor) {
    copy.headers.set('x-visitor-address', visitor);
  } else {
    copy.headers.delete('x-visitor-address');
  }
  return copy;
}

/**
 * The entrypoint of the service binding. Only a Worker of this account can
 * call it, so it trusts the visitor address that the web Worker read from
 * `CF-Connecting-IP`.
 */
export class Internal extends WorkerEntrypoint<Env> {
  override fetch(request: Request) {
    return space(this.env).fetch(forwarded(request, request.headers.get('x-visitor-address')));
  }
}

/** The public routes of the API Worker. The visitor address is the one that Cloudflare saw. */
export default {
  fetch(request, env) {
    return space(env).fetch(forwarded(request, request.headers.get('cf-connecting-ip')));
  },
} satisfies ExportedHandler<Env>;
