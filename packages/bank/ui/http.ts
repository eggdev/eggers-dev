import * as ImportRoute from '@repo/bank/contract/import-route';
import * as Fields from '@repo/sync/contract/fields';
import * as Studio from '@repo/sync/ui/studio-http';
import { Effect, Schema } from 'effect';

const miningResult = Schema.declare((value): value is ImportRoute.MineGithubResult =>
  Fields.matches(ImportRoute.mineGithubResultFields, value),
);

export const mineGithubRepo = Effect.fn('Bank.mineGithubRepo')(function* (
  input: Fields.TypeOf<Exclude<typeof ImportRoute.mineGithubRepo.body, 'none'>>,
) {
  const http = yield* Studio.StudioHttp;
  return yield* http.postJson(ImportRoute.mineGithubRepo.path, input, miningResult);
});
