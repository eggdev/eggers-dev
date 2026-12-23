import { expect, test } from 'bun:test';

import { button } from '@repo/design-system/ui/web/button';
import { empty } from '@repo/design-system/ui/web/empty';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { field } from '@repo/design-system/ui/web/field';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import { Effect, Layer, Schema } from 'effect';
import { UiSchema } from 'effect/ui';
import { Html } from 'effect/ui/html';
import { HtmlLocator, HtmlPlay } from 'effect/ui/html/testing';
import { Locator, TestHost } from 'effect/ui/testing';

const Message = UiSchema.TaggedEnum({ Open: {}, Edit: {} });
const Fixture = Html.component({
  name: 'WorkspaceFieldTest',
  model: Schema.String,
  message: Message,
}).make({
  init: () => '',
  update: {
    Open: () => 'Opened',
    Edit: () => 'Edited',
  },
  view: (h, model) =>
    Workspace.collection(h, {
      title: 'Applications',
      back: h.a.attr('href', '/studio').children('Back'),
      count: 2,
      children: [
        Workspace.row(h, {
          title: 'Job details',
          href: '/studio/jobs/1',
          meta: h.span.children('Engineer'),
          actions: button(h, { label: 'Edit', variant: 'secondary', onPress: Message.Edit() }),
        }),
        Workspace.row(h, { title: 'Preview', onOpen: Message.Open(), updated: 'Today' }),
        h.p.children(model),
        field(h, {
          label: 'Company',
          htmlFor: 'company',
          tooltip: 'Enter the company that posted the job.',
          description: 'Company name from the posting.',
          error: 'Enter a company.',
          children: h.input,
        }),
        empty(h, { title: 'No saved jobs' }),
        emptyState(h, { title: 'No applications' }),
        emptyState(h, { title: 'Could not load results', tone: 'error' }),
      ],
    }),
});

test('workspace targets keep row actions independent and show a direction indicator', async () => {
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Fixture, {});
        const nodes = Locator.elements(play.root.container);
        const header = nodes.find((node) => node.tag === 'header');
        expect(header?.children?.map((node) => node.tag)).toEqual(['a', 'h1', 'span']);
        const link = play.root.get(Locator.attr('href', '/studio/jobs/1'));
        expect(link.tag).toBe('a');
        expect(link.children?.some((node) => node.tag === 'button')).toBe(false);
        expect(link.children?.at(-1)?.attrs).toMatchObject({
          class: 'workspace-chevron',
          'aria-hidden': 'true',
        });
        const edit = HtmlLocator.role('button', { name: 'Edit' });
        expect(play.root.get(edit).attrs?.['data-variant']).toBe('secondary');
        yield* play.click(edit);
        yield* play.expect(Locator.text('Edited')).toExist();
        const open = HtmlLocator.role('button', { name: /Preview/u });
        expect(play.root.get(open).attrs?.['type']).toBe('button');
        yield* play.click(open);
        yield* play.expect(Locator.text('Opened')).toExist();
      }),
    ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer()))),
  );
});

test('field help has one label and opens on focus while the error describes the input', async () => {
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(Fixture, {});
        const labels = Locator.elements(play.root.container).filter((node) => node.tag === 'label');
        expect(labels.map((node) => [node.attrs?.['for'], Locator.textOf(node)])).toEqual([
          ['company', 'Company'],
        ]);
        const input = play.root.get(HtmlLocator.role('textbox', { name: 'Company' }));
        expect(input.attrs?.['aria-describedby']).toBe('company-description');
        yield* play.expect(Locator.text('Enter a company.')).toExist();
        const help = HtmlLocator.role('button', { name: 'Help for Company' });
        yield* play.fire(help, 'focus', { focusVisible: true });
        yield* play.expect(Locator.text('Enter the company that posted the job.')).toExist();
        expect(play.root.get(help).attrs?.['aria-describedby']).toBeDefined();
        expect(
          Locator.elements(play.root.container)
            .filter((node) => node.attrs?.['data-empty-state'] === '')
            .map(Locator.textOf),
        ).toEqual(['No saved jobs', 'No applications']);
      }),
    ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer()))),
  );
});
