import { expect, test } from 'bun:test';

import * as HomeChat from '@features/studio/model/home-chat';
import * as StudioHttp from '@repo/sync/ui/studio-http';
import { StudioHttpError } from '@repo/sync/ui/studio-http-error';
import { Effect, Layer, Schema } from 'effect';

test('HomeChat.readAlerts requests excludeClosed: true', async () => {
  const seen: string[] = [];
  const httpLayer = Layer.succeed(StudioHttp.StudioHttp, {
    getJson: (path, schema) => {
      seen.push(path);
      return Schema.decodeUnknownEffect(schema)({
        jobs: [],
        nextCursor: null,
        total: 0,
        stageCounts: { Found: 0, Saved: 0, Applied: 0, Interviewing: 0, Offer: 0, Closed: 1 },
        alertCount: 0,
      }).pipe(
        Effect.mapError(
          () => new StudioHttpError({ status: 500, message: 'Unexpected fixture decode error' }),
        ),
      );
    },
    postJson: () => Effect.fail(new StudioHttpError({ status: 404, message: 'unused' })),
    postStream: () => Effect.fail(new StudioHttpError({ status: 404, message: 'unused' })),
  });
  const result = await Effect.runPromise(HomeChat.readAlerts().pipe(Effect.provide(httpLayer)));
  expect(result).toEqual({ alerts: [], total: 0 });
  expect(seen).toHaveLength(1);
  expect(seen[0]).toContain('hasAlerts=true');
  expect(seen[0]).toContain('excludeClosed=true');
});
