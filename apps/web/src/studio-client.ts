import { accessClient } from '@repo/access/runtime/client';
import * as ClientApp from '@repo/application/ui/client';
import { bankClient } from '@repo/bank/runtime/client';
import { chatClient } from '@repo/chat/runtime/client';
import { jobsClient } from '@repo/jobs/runtime/client';
import { profileClient } from '@repo/profile/runtime/client';
import * as Cache from '@repo/sync/runtime/cache';
import { Effect, Layer } from 'effect';

const clientPackages = [accessClient, profileClient, bankClient, chatClient, jobsClient] as const;

function syncSocketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/sync`;
}

/**
 * Provides the managed slim `ClientApplication` / `ClientSync` store backed by
 * `localStorage` warm cache and the Effect RPC WebSocket transport to `/sync`.
 * Only lightweight control and bank/profile records sync here; heavy
 * jobs/companies/resumes load on demand through `/studio/query/*`.
 */
export const studioApplication = ClientApp.ClientApplication.layer(clientPackages, {
  url: syncSocketUrl(),
  connectionReady: Effect.void,
}).pipe(Layer.provide(Cache.webCacheLayer));
