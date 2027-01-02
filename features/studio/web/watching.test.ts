import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/watching-screen';
import * as Web from '@features/studio/web/watching';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Preferences from '@repo/jobs/contract/preferences';
import * as Pool from '@repo/sync/runtime/pool';
import * as Client from '@repo/sync/ui/client';
import { Effect, Stream } from 'effect';
import { HtmlScene } from 'effect/ui/html/testing';
import { Locator, Story } from 'effect/ui/testing';

test('normalizes comma and newline separated preferences without erasing the first spelling', () => {
  expect(Screen.preferenceChange('places', ' New  York, new york\nOslo,, ')).toEqual({
    places: ['New York', 'Oslo'],
  });
});

test('bounds yearly pay and preserves a blank field for no requirement', () => {
  expect(Screen.preferenceChange('payFloor', '90000000')).toEqual({ payFloor: 10_000_000 });
  expect(Screen.preferenceChange('payFloor', '-1')).toEqual({ payFloor: 0 });
  expect(Screen.preferenceText('payFloor', Preferences.noPreferences)).toBe('');
});

test('edits individual fields without resubmitting a stale preferences snapshot', () => {
  expect(Screen.preferenceChange('careerDirection', '  Build distributed systems ')).toEqual({
    careerDirection: 'Build distributed systems',
  });
});

test('watching only emits a hydrated empty list after the pool loads', async () => {
  const pool = Pool.createPool([], { records: [Jobs.watchedCompanyRecord], commands: [] });
  const updates = await Effect.runPromise(
    Screen.watchedCompaniesState.pipe(
      Stream.tap(({ hydrated }) =>
        Effect.sync(() => {
          if (!hydrated) {
            pool.applyGroups(['org:test'], []);
          }
        }),
      ),
      Stream.take(2),
      Stream.runCollect,
      Effect.provide(Client.ClientSync.layer(pool)),
    ),
  );
  expect(updates.map(({ hydrated, companies }) => [hydrated, companies])).toEqual([
    [false, []],
    [true, []],
  ]);
});

test('shows 24h external search links only when title words are set', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const props = { pulseVersion: 0 };
        const story = yield* Story.make(Web.WatchingScreen, props);
        story.send(Screen.Message.CompaniesRead({ companies: [], hydrated: true }));
        const emptyScene = HtmlScene.start(Web.WatchingScreen, props).given(story.model);
        expect(Locator.text('Search beyond catalog').all(emptyScene.root)).toHaveLength(0);

        story.send(
          Screen.Message.PreferencesRead({
            preferences: {
              ...Preferences.noPreferences,
              titleWords: ['Staff Engineer'],
              places: ['Austin, TX'],
              remote: true,
            },
          }),
        );
        const filledScene = HtmlScene.start(Web.WatchingScreen, props).given(story.model);
        expect(Locator.text('Search beyond catalog').all(filledScene.root)).toHaveLength(1);
        const externalLinks = Locator.attr('target', '_blank').all(filledScene.root);
        expect(externalLinks).toHaveLength(2);
        expect(externalLinks.map((node) => node.attrs?.['rel'])).toEqual([
          'noopener noreferrer',
          'noopener noreferrer',
        ]);
        expect(externalLinks.map((node) => node.attrs?.['href'])).toEqual([
          expect.stringContaining('site%3Aboards.greenhouse.io'),
          expect.stringContaining('ibp=htl%3Bjobs'),
        ]);
      }),
    ),
  ));

test('clears previous section save status so only one All changes saved line renders', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const props = { pulseVersion: 0 };
        const story = yield* Story.make(Web.WatchingScreen, props);
        story.send(Screen.Message.CompaniesRead({ companies: [], hydrated: true }));

        story.send(Screen.Message.PreferenceCommitted({ field: 'places', raw: 'Oslo' }));
        expect(story.model.status.preferences).toBe('Saving…');
        story
          .expectExact(
            Screen.SaveWatching.make({
              request: Screen.actions.Preferences(),
              edit: { field: 'places', raw: 'Oslo' },
            }),
          )
          .resolve(Screen.SaveWatching, '');
        expect(story.model.status.preferences).toBe('All changes saved');
        expect(story.model.status.stops).toBe('');

        story.send(Screen.Message.OptionsChanged({ value: { needsSponsorship: true } }));
        expect(story.model.status.preferences).toBe('');
        expect(story.model.status.stops).toBe('Saving…');
        story
          .expectExact(
            Screen.SaveWatching.make({
              request: Screen.actions.Preferences(),
              edit: { value: { needsSponsorship: true } },
            }),
          )
          .resolve(Screen.SaveWatching, '');
        expect(story.model.status.preferences).toBe('');
        expect(story.model.status.stops).toBe('All changes saved');

        const scene = HtmlScene.start(Web.WatchingScreen, props).given(story.model);
        expect(Locator.text('All changes saved').all(scene.root)).toHaveLength(1);
      }),
    ),
  ));
