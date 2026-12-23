import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/linkedin-screen';
import * as Web from '@features/studio/web/linkedin';
import * as BankRuntime from '@repo/bank/runtime/client';
import * as JobsRuntime from '@repo/jobs/runtime/client';
import * as Profile from '@repo/profile/contract/profile';
import * as ProfileQuery from '@repo/profile/ui/profile-query';
import * as Pool from '@repo/sync/runtime/pool';
import * as Client from '@repo/sync/ui/client';
import { Effect, Layer, Stream } from 'effect';
import { HtmlPlay } from 'effect/ui/html/testing';
import { Locator, Story, TestHost } from 'effect/ui/testing';

test('a write refusal surfaces separately from editing status', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const { ChangeLinkedIn, Message } = Screen;
        const story = yield* Story.make(Web.LinkedInScreen, { pulseVersion: 0 });
        story
          .loaded('profile', Profile.emptyProfile(''))
          .send(Message.Write())
          .expectExact(ChangeLinkedIn.make({ intent: 'write' }))
          .resolve(
            ChangeLinkedIn,
            Message.WriteFinished({ error: 'Your knowledge bank holds no facts yet.' }),
          );
        expect(story.model.writeError).toBe('Your knowledge bank holds no facts yet.');
        expect(story.model.edited).toBe(false);
      }),
    ),
  ));

test('LinkedInScreen gates on hydration, hides empty Top skills, and formats stale status without em-dash', async () => {
  expect(
    Screen.linkedInStatus(
      {
        id: 'linkedin',
        state: 'ready',
        problem: '',
        headline: 'Engineer',
        about: 'Builds systems',
        entries: [],
        bankVersion: 'v1',
        updatedAt: '2026-12-22T00:00:00.000Z',
      },
      false,
      true,
    ),
  ).toBe('Ready, bank changed since this was written');

  const pool = Pool.createPool(
    [...BankRuntime.bankClient.localChanges, ...JobsRuntime.jobsClient.localChanges],
    [BankRuntime.bankClient.contract, JobsRuntime.jobsClient.contract],
  );
  const profileLayer = ProfileQuery.ProfileQuery.toLayer(
    Effect.succeed(() => Stream.succeed(Profile.emptyProfile(''))),
  );

  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Web.LinkedInScreen, { pulseVersion: 0 });
        yield* play.expect(Locator.attr('aria-label', 'Loading LinkedIn copy')).toExist();
        expect(Locator.textOf(play.root.container)).not.toContain('Not written yet');

        pool.applyGroups(['org:test'], []);
        yield* play.expect(Locator.text('Write LinkedIn copy')).toExist();
        expect(Locator.textOf(play.root.container)).not.toContain('Top skills');
      }),
    ).pipe(
      Effect.provide(Layer.mergeAll(TestHost.layer(), Client.ClientSync.layer(pool), profileLayer)),
    ),
  );
});
