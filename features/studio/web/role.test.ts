import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/role-screen';
import { RoleScreen } from '@features/studio/web/role';
import * as Routes from '@repo/application/ui/routes';
import * as Bank from '@repo/bank/contract/bank';
import * as Runtime from '@repo/bank/runtime/client';
import * as ImportTesting from '@repo/bank/testing/import';
import * as Pool from '@repo/sync/runtime/pool';
import * as Client from '@repo/sync/ui/client';
import { Effect, Layer } from 'effect';
import { Router } from 'effect/ui';
import { HtmlPlay } from 'effect/ui/html/testing';
import { Locator, TestHost } from 'effect/ui/testing';

test('the role editor keeps a side project URL and saves only the origin for employer websites', () => {
  const url = 'https://Brambleworks.example/about?ref=cv';
  expect(Screen.roleEdit(ImportTesting.role({ kind: 'job' }), 'website', url)).toEqual({
    value: 'https://brambleworks.example',
    problem: undefined,
  });
  expect(Screen.roleEdit(ImportTesting.role({ kind: 'side' }), 'website', url)).toEqual({
    value: 'https://brambleworks.example/about?ref=cv',
    problem: undefined,
  });
});

test('the role editor flags a reversed date range', () => {
  const role = ImportTesting.role({ start: '2024-04' });
  expect(Screen.roleEdit(role, 'end', '2023-12').problem).toContain(
    'The end comes before the start',
  );
  expect(RoleScreen.props.make({ roleId: 'role', pulseVersion: 0 }).roleId).toBe('role');
});

test('RoleScreen gates on hydration, renders projects as Workspace rows, and hides empty Technologies', async () => {
  const { bankClient } = Runtime;
  const pool = Pool.createPool(bankClient.localChanges, bankClient.contract);
  pool.run(Bank.addRole, { id: 'role-1', kind: 'job' });
  pool.run(Bank.editRole, { id: 'role-1', employer: 'Brambleworks', title: 'Engineer' });
  pool.run(Bank.addProject, { id: 'proj-1', roleId: 'role-1' });
  pool.run(Bank.editProject, { id: 'proj-1', name: 'Checkout' });

  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(RoleScreen, { roleId: 'role-1', pulseVersion: 0 });
        yield* play.expect(Locator.attr('aria-label', 'Loading role')).toExist();
        expect(Locator.textOf(play.root.container)).not.toContain('Role not found');

        pool.applyGroups(['org:test'], []);
        yield* play.expect(Locator.text('Brambleworks')).toExist();
        yield* play.expect(Locator.text('Checkout')).toExist();
        expect(Locator.textOf(play.root.container)).not.toContain('No technologies yet.');

        const projectLink = play.root.get(Locator.attr('href', '/studio/bank/proj-1'));
        expect(projectLink.children?.at(-1)?.attrs).toMatchObject({ class: 'workspace-chevron' });
      }),
    ).pipe(
      Effect.provide(
        Layer.mergeAll(
          TestHost.layer(),
          Client.ClientSync.layer(pool),
          Router.memory({ routes: Routes.WebRoute, url: '/studio/bank/role/role-1' }),
        ),
      ),
    ),
  );
});
