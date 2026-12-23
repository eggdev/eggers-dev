import { expect, test } from 'bun:test';

import * as Shared from '@features/studio/model/bank-screen';
import * as Screen from '@features/studio/model/project-screen';
import { ProjectScreen } from '@features/studio/web/project';
import * as Routes from '@repo/application/ui/routes';
import * as Bank from '@repo/bank/contract/bank';
import * as Runtime from '@repo/bank/runtime/client';
import * as Pool from '@repo/sync/runtime/pool';
import * as Client from '@repo/sync/ui/client';
import { Effect, Layer, Schema } from 'effect';
import { Router } from 'effect/ui';
import { HtmlPlay } from 'effect/ui/html/testing';
import { Locator, Story, TestHost } from 'effect/ui/testing';

test('the project editor accepts every CARL part, scope field, and optional tab prop', () => {
  const isField = Schema.is(Screen.projectField);
  for (const field of [
    'context',
    'action',
    'result',
    'learning',
    'teamSize',
    'partners',
    'reach',
  ]) {
    expect(isField(field)).toBe(true);
  }
  expect(isField('private')).toBe(false);
  expect(ProjectScreen.props.make({ projectId: 'project', pulseVersion: 0 }).projectId).toBe(
    'project',
  );
  expect(
    ProjectScreen.props.make({ projectId: 'project', pulseVersion: 0, tab: 'story' }).tab,
  ).toBe('story');
});

test('project tab selection derives from props and syncs to the URL with replace', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        expect(Screen.tabOf()).toBe('facts');
        expect(Screen.tabOf('invalid')).toBe('facts');
        expect(Screen.tabOf('story')).toBe('story');
        expect(Screen.tabOf('technologies')).toBe('technologies');
        const story = yield* Story.make(ProjectScreen, {
          projectId: 'project',
          pulseVersion: 0,
          tab: 'story',
        });
        story
          .send(Screen.Message.SelectedTab({ tab: 'technologies' }))
          .expectExact(
            Shared.BankNavigate.make({
              href: Routes.WebRoute.BankProject.href({
                params: { id: 'project' },
                search: { tab: 'technologies' },
              }),
              replace: true,
            }),
          )
          .resolve(Shared.BankNavigate, 'navigated');
        story.send(Screen.Message.ToggledAllFacts());
        expect(story.model.showAllFacts).toBe(true);
      }),
    ),
  ));

test('project and fact privacy dispatch the same server-waiting command with the correct record', () => {
  Effect.gen(function* () {
    const story = yield* Story.make(ProjectScreen, { projectId: 'project', pulseVersion: 0 });
    story
      .send(Screen.Message.ChangedPrivacy({ record: 'fact', id: 'fact', value: true }))
      .expectExact(Shared.BankPrivacy.make({ record: 'fact', id: 'fact', private: true }))
      .resolve(Shared.BankPrivacy, null)
      .send(Screen.Message.ChangedPrivacy({ record: 'project', id: 'project', value: true }))
      .expectExact(Shared.BankPrivacy.make({ record: 'project', id: 'project', private: true }))
      .resolve(Shared.BankPrivacy, 'Try again');
    expect(story.model.edited).toBe(true);
    expect(story.model.error).toBe('Try again');
  }).pipe(Effect.scoped, Effect.runSync);
});

test('ProjectScreen gates on hydration and caps more than 8 facts behind a Show all toggle', async () => {
  const { bankClient } = Runtime;
  const pool = Pool.createPool(bankClient.localChanges, bankClient.contract);
  pool.run(Bank.addProject, { id: 'proj-1', roleId: '' });
  pool.run(Bank.editProject, { id: 'proj-1', name: 'Search engine' });
  for (let index = 1; index <= 10; index++) {
    pool.run(Bank.addFact, {
      id: `fact-${index}`,
      projectId: 'proj-1',
      text: `Shipped milestone ${index}.`,
    });
  }

  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(ProjectScreen, { projectId: 'proj-1', pulseVersion: 0 });
        yield* play.expect(Locator.attr('aria-label', 'Loading project')).toExist();
        expect(Locator.textOf(play.root.container)).not.toContain('Project not found');

        pool.applyGroups(['org:test'], []);
        yield* play.expect(Locator.text('Search engine')).toExist();
        yield* play.expect(Locator.text('Show all 10 facts')).toExist();
      }),
    ).pipe(
      Effect.provide(
        Layer.mergeAll(
          TestHost.layer(),
          Client.ClientSync.layer(pool),
          Router.memory({ routes: Routes.WebRoute, url: '/studio/bank/proj-1' }),
        ),
      ),
    ),
  );
});
