import { Context } from 'effect';

/** A Cloudflare Container or local HTTP transport reaching Laya (`/v1/systemone`). */
export type LayaTransport = {
  readonly fetch: (path: string, init: RequestInit) => Promise<Response>;
};

/**
 * The Cloudflare Container transport for Laya, provided by `apps/api/src/space.ts`.
 * Without a binding or a `LAYA_BASE_URL` setting, `DecisionModel` is not connected.
 */
export const LayaBinding = Context.Reference<LayaTransport | null>('model/LayaBinding', {
  defaultValue: () => null,
});
