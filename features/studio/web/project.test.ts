import { expect, test } from 'bun:test';

import * as Fields from '@features/studio/model/bank-fields';
import * as Shared from '@features/studio/model/bank-screen';
import * as Screen from '@features/studio/model/project-screen';
import { ProjectScreen } from '@features/studio/web/project';
import * as Routes from '@repo/application/ui/routes';
import * as Bank from '@repo/bank/contract/bank';
import * as Tree from '@repo/bank/contract/tree';
import * as Runtime from '@repo/bank/runtime/client';
import * as Fixtures from '@repo/bank/testing/public';
import * as Pool from '@repo/sync/runtime/pool';
import * as Client from '@repo/sync/ui/client';
import { Effect, Layer, Schema } from 'effect';
import { Router } from 'effect/ui';
import { Html } from 'effect/ui/html';
import { HtmlPlay, HtmlScene } from 'effect/ui/html/testing';
import { Locator, Story, TestHost } from 'effect/ui/testing';

test('refocusing a moved bank field before blur keeps the unsent draft and commits it once', () => {
  const Field = Html.component(Fields.fieldDefinition).make({
    ...Fields.fieldLogic,
    view: (h) => h.input,
  });
  Effect.gen(function* () {
    const field = yield* Story.make(Field, { id: 'fact-b', label: 'Fact 2', value: '' });
    const value = 'Wrote the on-call guide.';
    field
      .send(Fields.FieldMessage.Focused())
      .send(Fields.FieldMessage.Typed({ value }))
      .emitted({ _tag: 'Dirty', dirty: true })
      .send(Fields.FieldMessage.Focused());
    expect(field.model.draft).toBe(value);
    field
      .send(Fields.FieldMessage.Blurred())
      .emitted({ _tag: 'Changed', value })
      .send(Fields.FieldMessage.Committed({ value }))
      .send(Fields.FieldMessage.Focused());
    expect(field.model.draft).toBeNull();
  }).pipe(Effect.scoped, Effect.runSync);
});

test('a delayed creation time cannot swap the two fact fields during an edit', () => {
  Effect.gen(function* () {
    const story = yield* Story.make(ProjectScreen, { projectId: 'p', pulseVersion: 0 });
    const project = Fixtures.project('p', '');
    const first = Fixtures.fact('a', 'p');
    const second = Fixtures.fact('b', 'p', { text: '' });
    const load = (facts: Bank.Fact[], pending = false) => {
      const tree = Tree.bankTree([], [project], facts);
      story.send(Screen.Message.Loaded({ tree, discarded: false, pending }));
      return story.model.tree?.outside[0]?.facts;
    };
    expect(load([first, second])).toEqual([first, second]);
    const confirmed = { ...first, createdAt: '2026-11-21T12:00:01.000Z', text: 'Saved first.' };
    expect(load([confirmed, second], true)).toEqual([confirmed, second]);
    story.send(Screen.Message.FieldDirty({ id: 'fact-b', dirty: true }));
    expect(load([confirmed, second])).toEqual([confirmed, second]);
    expect(story.model.dirtyFields).toEqual(['fact-b']);
    const third = Fixtures.fact('c', 'p');
    expect(load([third, confirmed, second])).toEqual([confirmed, second, third]);
    expect(load([third, second])).toEqual([second, third]);
    story.send(Screen.Message.FieldDirty({ id: 'fact-b', dirty: false }));
    expect(load([confirmed, second])).toEqual([second, confirmed]);
  }).pipe(Effect.scoped, Effect.runSync);
});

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

test('ProjectScreen reports Saving while a field has unsaved edits and clears dirtyFields atomically on commit', () => {
  Effect.gen(function* () {
    const props = { projectId: 'proj-1', pulseVersion: 0 };
    const story = yield* Story.make(ProjectScreen, props);
    const now = '2026-12-22T00:00:00.000Z';
    const tree = {
      roles: [],
      outside: [
        {
          project: {
            id: 'proj-1',
            roleId: '',
            name: 'Payments queue',
            context: '',
            action: '',
            result: '',
            learning: '',
            private: false,
            createdAt: now,
            updatedAt: now,
          },
          facts: [
            {
              id: 'fact-2',
              projectId: 'proj-1',
              text: '',
              private: false,
              createdAt: now,
              updatedAt: now,
            },
          ],
        },
      ],
    };
    story
      .send(Screen.Message.Hydrated({ hydrated: true }))
      .send(Screen.Message.Loaded({ tree, discarded: false, pending: false }))
      .send(Screen.Message.Changed({ change: Screen.Change.AddedFact() }))
      .expectExact(
        Screen.EditProject.make({
          id: 'proj-1',
          change: Screen.Change.AddedFact(),
          group: 'AddedFact',
        }),
      )
      .resolve(Screen.EditProject, null);

    const savedScene = HtmlScene.start(ProjectScreen, props).given(story.model);
    expect(Locator.textOf(savedScene.root)).toContain('All changes saved');

    story.send(Screen.Message.FieldDirty({ id: 'fact-fact-2', dirty: true }));
    expect(story.model.dirtyFields).toEqual(['fact-fact-2']);
    const dirtyScene = HtmlScene.start(ProjectScreen, props).given(story.model);
    expect(Locator.textOf(dirtyScene.root)).toContain('Saving…');
    expect(Locator.textOf(dirtyScene.root)).not.toContain('All changes saved');

    const editFact = Screen.Change.EditedFact({
      id: 'fact-2',
      text: 'Wrote the on-call guide.',
      next: false,
    });
    story
      .send(Screen.Message.Changed({ change: editFact }))
      .expectExact(
        Screen.EditProject.make({ id: 'proj-1', change: editFact, group: 'fact-fact-2' }),
      )
      .resolve(Screen.EditProject, null);
    expect(story.model.dirtyFields).toEqual([]);
  }).pipe(Effect.scoped, Effect.runSync);
});
