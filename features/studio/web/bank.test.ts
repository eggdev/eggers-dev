import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/bank-screen';
import * as Web from '@features/studio/web/bank';
import * as Routes from '@repo/application/ui/routes';
import * as Bank from '@repo/bank/contract/bank';
import * as Runtime from '@repo/bank/runtime/client';
import * as BankUi from '@repo/bank/ui/bank';
import * as Pool from '@repo/sync/runtime/pool';
import * as Client from '@repo/sync/ui/client';
import { Effect, Layer } from 'effect';
import { Router } from 'effect/ui';
import { HtmlPlay, HtmlScene } from 'effect/ui/html/testing';
import { Locator, Story, TestHost } from 'effect/ui/testing';

test('the bank screen accepts the Studio pulse and search query props and syncs search to the URL', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        expect(Web.BankScreen.props.make({ pulseVersion: 2 })).toEqual({ pulseVersion: 2 });
        const story = yield* Story.make(Web.BankScreen, { pulseVersion: 2, q: 'sqlite' });
        story
          .send(Screen.Message.TypedSearch({ query: 'routing ' }))
          .expectExact(
            Screen.BankNavigate.make({
              href: Routes.WebRoute.Bank.href({ search: { q: 'routing ' } }),
              replace: true,
            }),
          )
          .resolve(Screen.BankNavigate, 'navigated');
        story
          .send(Screen.Message.TypedSearch({ query: '   ' }))
          .expectExact(
            Screen.BankNavigate.make({
              href: Routes.WebRoute.Bank.href({ search: {} }),
              replace: true,
            }),
          )
          .resolve(Screen.BankNavigate, 'navigated');
      }),
    ),
  ));

test('BankScreen shows a skeleton until hydrated, reacts to URL q prop changes, and renders clickable Workspace rows', async () => {
  const { bankClient } = Runtime;
  const pool = Pool.createPool(bankClient.localChanges, bankClient.contract);
  pool.run(Bank.addRole, { id: 'role-1', kind: 'job' });
  pool.run(Bank.editRole, { id: 'role-1', employer: 'Acme', title: 'Staff Engineer' });
  pool.run(Bank.addProject, { id: 'proj-1', roleId: 'role-1' });
  pool.run(Bank.editProject, { id: 'proj-1', name: 'Route planner' });

  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Web.BankScreen, { pulseVersion: 0 });
        yield* play.expect(Locator.attr('aria-label', 'Loading knowledge bank')).toExist();
        expect(Locator.textOf(play.root.container)).not.toContain('Your knowledge bank is empty');

        pool.applyGroups(['org:test'], []);
        yield* play.expect(Locator.text('Acme')).toExist();
        yield* play.expect(Locator.text('Route planner')).toExist();
        expect(Locator.textOf(play.root.container)).not.toContain('Side projects');
        expect(Locator.textOf(play.root.container)).not.toContain('No employer');

        const roleLink = Locator.attr('href', '/studio/bank/role/role-1').all(
          play.root.container,
        )[0];
        expect(roleLink?.children?.at(-1)?.attrs).toMatchObject({ class: 'workspace-chevron' });
      }),
    ).pipe(
      Effect.provide(
        Layer.mergeAll(
          TestHost.layer(),
          Client.ClientSync.layer(pool),
          Router.memory({ routes: Routes.WebRoute, url: '/studio/bank' }),
        ),
      ),
    ),
  );

  const role = pool.get(Bank.roleRecord, 'role-1');
  const project = pool.get(Bank.projectRecord, 'proj-1');
  if (!role || !project) {
    throw new Error('Expected seeded role and project.');
  }
  HtmlScene.start(Web.BankScreen, { pulseVersion: 0 })
    .given({
      hydrated: true,
      tree: { roles: [{ role, projects: [{ project, facts: [] }] }], outside: [] },
      credentials: { education: [], certifications: [] },
      failed: false,
    })
    .expect(Locator.text('Acme'))
    .toExist()
    .props({ pulseVersion: 0, q: 'nonexistent-keyword' })
    .expect(Locator.text('Nothing in your bank matches “nonexistent-keyword”'))
    .toExist();
});

test('a server-only privacy change stays pending and a rejection reaches the status', async () => {
  const { bankClient } = Runtime;
  const pool = Pool.createPool(bankClient.localChanges, bankClient.contract);
  pool.run(Bank.addProject, { id: 'project', roleId: '' });
  pool.run(Bank.addFact, { id: 'fact', projectId: 'project', text: 'Saved three hours.' });
  const rejection = await Effect.runPromise(
    Effect.gen(function* () {
      const tx = yield* BankUi.runBankCommand(Bank.markPrivate, {
        record: 'fact',
        id: 'fact',
        private: true,
      });
      expect(pool.get(Bank.factRecord, 'fact')?.private).toBe(false);
      expect(pool.isPending(tx)).toBe(true);
      return yield* Screen.acknowledged(
        Effect.sync(() => {
          pool.settle([
            {
              transactionId: tx,
              status: 'rejected',
              syncId: null,
              reason: 'Denied',
              code: 'forbidden',
            },
          ]);
          return tx;
        }),
      );
    }).pipe(Effect.provide(Client.ClientSync.layer(pool))),
  );
  expect(rejection).toBe('Denied');
  expect(pool.get(Bank.factRecord, 'fact')?.private).toBe(false);
});
