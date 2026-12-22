import { expect, test } from 'bun:test';

import * as Actor from '@repo/identity/testing/actor';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import { readPublicProfileRoute } from '@repo/profile/runtime/routes.server';
import * as Profile from '@repo/profile/testing/profile';
import * as Database2 from '@repo/sync/service/database';
import { Effect } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';

const at = '2026-11-21T12:00:00.000Z';

/** Reads the public profile as a visitor, with no cookie, or as another organization. */
function read(organizationId?: string) {
  const headers: globalThis.Record<string, string> = organizationId
    ? { 'x-dev-organization-id': organizationId }
    : {};
  return readPublicProfileRoute
    .handle(HttpServerRequest.fromWeb(new Request('http://api.test/public/profile', { headers })))
    .pipe(
      Effect.map((response) => HttpServerResponse.toWeb(response)),
      Effect.flatMap((response) =>
        Effect.promise(async () => ({
          cache: response.headers.get('cache-control'),
          body: await response.text(),
        })),
      ),
    );
}

test('the public read answers null before the first edit, then only the public fields', async () => {
  const [before, after, other] = await Effect.runPromise(
    Effect.gen(function* () {
      const empty = yield* read();
      yield* editProfileServer.run(
        { name: 'Robin Vale', headline: 'Engineer', voice: 'Dry and short.', at },
        { db: yield* Database2.Database, actor: Actor.testActor },
      );
      return [empty, yield* read(), yield* read('org-other')] as const;
    }).pipe(Effect.provide(Profile.ProfileTest())),
  );
  expect(JSON.parse(before.body)).toEqual({ profile: null });
  expect(JSON.parse(after.body)).toEqual({
    profile: {
      name: 'Robin Vale',
      headline: 'Engineer',
      pitch: '',
      howIWork: '',
      email: '',
      phone: '',
      place: '',
      links: [],
      searchTitle: '',
      searchDescription: '',
      previewImage: '',
      showInSearch: true,
      // The server stamps the time of the edit.
      updatedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u),
    },
  });
  expect(after.body).not.toContain('Dry and short');
  expect(after.body).not.toContain(Actor.testActor.organizationId);
  expect(after.cache).toBe('no-store');
  expect(JSON.parse(other.body)).toEqual({ profile: null });
});
