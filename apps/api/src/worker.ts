import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';

import { forwarded, isPublicPath } from '@/forward';
import { openSpace } from '@/space';
import type { Env } from '@/space';

/**
 * The owner's space: the one Durable Object of the API, bound as `SPACE`.
 * Wrangler reads the class from this module, so it is declared here, and its
 * logic is `openSpace` in `space.ts`. See
 * docs/contributing/decisions/0009-durable-object-sqlite.md.
 */
export class Space extends DurableObject<Env> {
  private readonly space = openSpace(this.ctx, this.env);

  override fetch(request: Request) {
    return this.space.fetch(request);
  }

  override webSocketMessage(socket: WebSocket, message: string | ArrayBuffer) {
    this.space.message(socket, message);
  }

  override webSocketClose(socket: WebSocket, code: number, reason: string) {
    this.space.closed(socket, code, reason);
  }

  override webSocketError(socket: WebSocket) {
    this.space.closed(socket, 1011, 'The socket failed.');
  }

  override alarm() {
    return this.space.alarm();
  }
}

/**
 * The class of the earlier Cloudflare Container, empty. It stays until the
 * owner deletes the Container and adds a migration with
 * `deleted_classes: ["Api"]`: a deploy with no `Api` class would fail, and
 * one that deletes it deletes its objects. Nothing binds it or calls it. See
 * the cutover in docs/contributing/setup/deploy.md.
 */
export class Api extends DurableObject<Env> {}

/** The one object: the product has one owner, so one space. */
const space = (env: Env) => env.SPACE.getByName('owner');

/**
 * The entrypoint of the service binding `API` of the web Worker. The server
 * render of the public page reads the public routes here, with no public host
 * name. It refuses every other path, since a request here carries no Access
 * token.
 */
export class Internal extends WorkerEntrypoint<Env> {
  override fetch(request: Request) {
    if (!isPublicPath(request.url)) {
      return new Response('The service binding reaches only /public/.', { status: 404 });
    }
    return space(this.env).fetch(forwarded(request, request.headers.get('x-visitor-address')));
  }
}

/**
 * The routes of the API Worker: the sync socket, the Home chat and the MCP
 * endpoint of the studio, which Access guards. Each request goes to the one
 * object, with the address of the visitor that Cloudflare saw.
 */
export default {
  fetch(request, env) {
    return space(env).fetch(forwarded(request, request.headers.get('cf-connecting-ip')));
  },
} satisfies ExportedHandler<Env>;
