import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/watching-screen';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Preferences from '@repo/jobs/contract/preferences';
import * as Pool from '@repo/sync/runtime/pool';
import * as Client from '@repo/sync/ui/client';
import { Effect, Stream } from 'effect';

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
