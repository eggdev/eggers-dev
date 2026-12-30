import * as ClientApp from '@repo/application/ui/client';
import * as Cache from '@repo/sync/runtime/cache';
import { Effect, Layer } from 'effect';

import { packages } from '@/lib/packages';

function syncSocketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/sync`;
}

/**
 * Provides the managed slim `ClientApplication` / `ClientSync` store backed by
 * `localStorage` warm cache and the Effect RPC WebSocket transport to `/sync`.
 * Only lightweight control and bank/profile records sync here; heavy
 * jobs, companies, resumes, and posts load on demand through `/studio/query/*`.
 */
export const studioApplication = ClientApp.ClientApplication.layer(packages, {
  url: syncSocketUrl(),
  connectionReady: Effect.void,
}).pipe(Layer.provide(Cache.webCacheLayer));
