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

test('an earlier places save cannot announce success while sponsorship is still queued', () =>
  Effect.gen(function* () {
    const props = { pulseVersion: 0 };
    const story = yield* Story.make(Web.WatchingScreen, props);
    const view = () => HtmlScene.start(Web.WatchingScreen, props).given(story.model).root;
    const places = Screen.SaveWatching.make({
      request: Screen.actions.Preferences(),
      edit: { field: 'places', raw: ' Oslo ' },
    });
    const sponsorship = Screen.SaveWatching.make({
      request: Screen.actions.Preferences(),
      edit: { value: { needsSponsorship: true } },
    });
    story
      .send(Screen.Message.CompaniesRead({ companies: [], hydrated: true }))
      .send(Screen.Message.PreferenceTyped({ field: 'places', raw: ' Oslo ' }))
      .send(Screen.Message.PreferenceCommitted({ field: 'places', raw: ' Oslo ' }))
      .send(Screen.Message.OptionsChanged({ value: { needsSponsorship: true } }))
      .expectExact(places, sponsorship)
      .resolve(places, '')
      .expectExact(sponsorship);
    expect(story.model.drafts.places).toBe('Oslo');
    expect(story.model.status.preferences).toBe('');
    expect(story.model.status.stops).toBe('Saving…');
    expect(Locator.text('All changes saved').all(view())).toHaveLength(0);
    expect(Locator.text('Saving…').all(view())).toHaveLength(1);

    story.resolve(sponsorship, '').expectNone();
    expect(story.model.status.stops).toBe('All changes saved');
    expect(Locator.text('All changes saved').all(view())).toHaveLength(1);
  }).pipe(Effect.scoped, Effect.runSync));

test('successive edits in one section wait for the final result and preserve newer drafts', () =>
  Effect.gen(function* () {
    const story = yield* Story.make(Web.WatchingScreen, { pulseVersion: 0 });
    for (const raw of ['Oslo', 'Bergen', 'Trondheim']) {
      story
        .send(Screen.Message.PreferenceTyped({ field: 'places', raw }))
        .send(Screen.Message.PreferenceCommitted({ field: 'places', raw }));
    }
    for (const raw of ['Oslo', 'Bergen']) {
      story.resolve(
        Screen.SaveWatching.make({
          request: Screen.actions.Preferences(),
          edit: { field: 'places', raw },
        }),
        '',
      );
      expect(story.model.drafts.places).toBe('Trondheim');
      expect(story.model.status.preferences).toBe('Saving…');
    }
    story.resolve(Screen.SaveWatching, 'Try again').expectNone();
    expect(story.model.status.preferences).toBe('Try again');
  }).pipe(Effect.scoped, Effect.runSync));

test('a queued success does not hide a failed save in another section', () =>
  Effect.gen(function* () {
    const story = yield* Story.make(Web.WatchingScreen, { pulseVersion: 0 });
    story
      .send(Screen.Message.PreferenceCommitted({ field: 'places', raw: 'Oslo' }))
      .send(Screen.Message.OptionsChanged({ value: { needsSponsorship: true } }))
      .resolve(Screen.SaveWatching, 'Places could not be saved');
    expect(story.model.status.preferences).toBe('Places could not be saved');
    expect(story.model.status.stops).toBe('Saving…');
    story.resolve(Screen.SaveWatching, '').expectNone();
    expect(story.model.status.preferences).toBe('Places could not be saved');
    expect(story.model.status.stops).toBe('');

    story
      .send(Screen.Message.PreferenceCommitted({ field: 'places', raw: 'Oslo' }))
      .resolve(Screen.SaveWatching, '');
    expect(story.model.status.preferences).toBe('All changes saved');
  }).pipe(Effect.scoped, Effect.runSync));

test('finishing a pull releases the button without replacing a later save status', () =>
  Effect.gen(function* () {
    const story = yield* Story.make(Web.WatchingScreen, { pulseVersion: 0 });
    story
      .send(Screen.Message.PullRequested())
      .send(Screen.Message.OptionsChanged({ value: { needsSponsorship: true } }))
      .resolve(Screen.SaveWatching, '');
    expect(story.model.pulling).toBe(false);
    expect(story.model.status.pull).toBe('');
    expect(story.model.status.stops).toBe('Saving…');
    story.resolve(Screen.SaveWatching, '').expectNone();
    expect(story.model.status.stops).toBe('All changes saved');
  }).pipe(Effect.scoped, Effect.runSync));

test('a missing board link and an unrelated pending save both keep their feedback', () =>
  Effect.gen(function* () {
    const story = yield* Story.make(Web.WatchingScreen, { pulseVersion: 0 });
    story
      .send(Screen.Message.OptionsChanged({ value: { needsSponsorship: true } }))
      .send(Screen.Message.WatchAdded());
    expect(story.model.status.watch).toBe('Paste the link to the job board.');
    expect(story.model.status.stops).toBe('Saving…');
    story.resolve(Screen.SaveWatching, '').expectNone();
    expect(story.model.status.watch).toBe('Paste the link to the job board.');
    expect(story.model.status.stops).toBe('');
  }).pipe(Effect.scoped, Effect.runSync));

test('a successful correction clears only the failed field it replaces', () =>
  Effect.gen(function* () {
    for (const field of ['places', 'titleWords'] as const) {
      const story = yield* Story.make(Web.WatchingScreen, { pulseVersion: 0 });
      story
        .send(Screen.Message.PreferenceCommitted({ field: 'places', raw: 'Oslo' }))
        .send(Screen.Message.PreferenceCommitted({ field, raw: 'Bergen' }))
        .resolve(Screen.SaveWatching, 'Places could not be saved');
      expect(story.model.status.preferences).toBe('Saving…');
      story.resolve(Screen.SaveWatching, '').expectNone();
      expect(story.model.status.preferences).toBe(
        field === 'places' ? 'All changes saved' : 'Places could not be saved',
      );
    }
  }).pipe(Effect.scoped, Effect.runSync));
