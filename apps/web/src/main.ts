import '@/global.css';
import * as ClientApp from '@repo/application/ui/client';
import * as Routes from '@repo/application/ui/routes';
import * as PublicChatClient from '@repo/chat/ui/public-chat-client';
import * as StudioChatClient from '@repo/chat/ui/studio-chat-client';
import * as EditProfile from '@repo/profile/ui/edit-profile';
import * as ProfileQuery from '@repo/profile/ui/profile-query';
import * as StudioHttp from '@repo/sync/ui/studio-http';
import { Effect, Layer } from 'effect';
import { Router } from 'effect/ui';
import { BrowserHost, BrowserRouter } from 'effect/ui/html';

import { registerServiceWorker } from '@/lib/service-worker';
import { WebApp } from '@/src/app';
import { showStartFailure } from '@/src/start-failure';
import { studioApplication } from '@/src/studio-client';

registerServiceWorker();

window.addEventListener('vite:preloadError', () => {
  window.location.reload();
});

const element = document.querySelector('#app');
if (!element) {
  throw new Error('The Studio document has no #app mount.');
}

const httpLayer = StudioHttp.studioHttpLayer();

const studioServices = Layer.mergeAll(
  ProfileQuery.ProfileQuery.layer,
  EditProfile.EditProfile.layer,
  StudioChatClient.StudioChatClient.layer,
  PublicChatClient.PublicChatClient.layer,
).pipe(Layer.provideMerge(httpLayer));

const mountStudio = Layer.launch(
  BrowserHost.mount(
    WebApp,
    Effect.gen(function* () {
      const route = yield* Router.currentRoute(Routes.WebRoute);
      const router = yield* Router.Router;
      return { route, index: router.location().index };
    }),
    element,
  ).pipe(
    Layer.provide(studioServices),
    Layer.provide(BrowserRouter.layer({ routes: Routes.WebRoute })),
  ),
);

ClientApp.clientLifetime(studioApplication, mountStudio, showStartFailure(element)).pipe(
  Effect.tap(() => Effect.sync(() => window.location.assign('/'))),
  Effect.runFork,
);
