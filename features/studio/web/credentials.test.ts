import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/credentials-screen';
import { CredentialsScreen } from '@features/studio/web/credentials';
import * as Credentials from '@repo/bank/contract/credentials';
import * as Runtime from '@repo/bank/runtime/client';
import * as Pool from '@repo/sync/runtime/pool';
import * as Client from '@repo/sync/ui/client';
import { Effect, Layer } from 'effect';
import { HtmlPlay } from 'effect/ui/html/testing';
import { Locator, TestHost } from 'effect/ui/testing';

const cert = (field: 'link' | 'year', value: string) =>
  Screen.Change.CertificationEdited({ id: 'cert', field, value });

test('certification edits normalize a pasted badge address and validate the year', () => {
  expect(Screen.credentialValue(cert('link', '  credly.com/badges/1  '))).toEqual({
    problem: undefined,
    value: 'https://credly.com/badges/1',
  });
  expect(Screen.credentialValue(cert('year', 'next')).problem).toBeDefined();
  expect(CredentialsScreen.props.make({ pulseVersion: 1 })).toEqual({ pulseVersion: 1 });
});

test('CredentialsScreen gates on hydration and caps more than 8 schools behind a toggle', async () => {
  const { bankClient } = Runtime;
  const pool = Pool.createPool(bankClient.localChanges, bankClient.contract);
  for (let index = 1; index <= 9; index++) {
    pool.run(Credentials.addEducation, { id: `school-${index}` });
    pool.run(Credentials.editEducation, { id: `school-${index}`, school: `University ${index}` });
  }

  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(CredentialsScreen, { pulseVersion: 0 });
        yield* play
          .expect(Locator.attr('aria-label', 'Loading education and certifications'))
          .toExist();

        pool.applyGroups(['org:test'], []);
        yield* play.expect(Locator.text('University 1')).toExist();
        yield* play.expect(Locator.text('Show all 9 schools')).toExist();
        expect(Locator.textOf(play.root.container)).not.toContain('University 9');
      }),
    ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer(), Client.ClientSync.layer(pool)))),
  );
});
