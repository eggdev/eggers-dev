import { expect, test } from 'bun:test';
import { symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

import * as Generator from '@tools/generators/feature/generator';
import * as Workspace from '@tools/generators/testing/workspace';

// Keep the generated list, selection and search. Extend the same model with a query and command.
function extendModel(source: string) {
  return source
    .replace('import { Component, UiSchema }', 'import { Command, Component, Query, UiSchema }')
    .replace(
      'import { Array, Option, Schema }',
      'import { Array, Effect, Layer, Option, Schema, Stream }',
    )
    .replace('const Model = Schema.Struct({', 'const Model = Schema.Struct({ value: Schema.Number,')
    .replace(
      'UiSchema.TaggedEnum({',
      'UiSchema.TaggedEnum({ Clicked: {}, Completed: { value: Schema.Number },',
    )
    .replace(
      'export const proofDefinition = {',
      `
class Change extends Command.Service<Change>()('proof/Change', { args: {}, success: Message }) {
  static readonly layer = this.toLayer(Effect.succeed(() => Effect.succeed(Message.Completed({ value: 1 }))));
}
class Info extends Query.StreamService<Info>()('proof/Info', { success: Schema.String }) {
  static readonly layer = this.toLayer(Effect.succeed(() => Stream.succeed('From query')));
}
export const proofLayers = Layer.merge(Info.layer, Change.layer);
export const proofDefinition = { queries: { info: { query: Info, args: () => ({}) } },`,
    )
    .replace("query: '', selectedId: null", "value: 0, query: '', selectedId: null")
    .replace(
      'update: {',
      `update: {
      Clicked: Definition.update('Clicked', ($) => $.run(Change.make({}))),
      Completed: Definition.update('Completed', ($, { value }) => $.evolve({ value })),`,
    );
}

const webProof = `import { expect, test } from 'bun:test';
import { HtmlLocator, HtmlPlay } from 'effect/ui/html/testing';
import { Locator, TestHost } from 'effect/ui/testing';
import { Effect } from 'effect';
import { ProofScreen as Web } from '@features/proof/web/proof-screen';
const records = [
  { id: 'a', title: 'East pavilion', description: 'Water meter unavailable' },
  { id: 'b', title: 'West annex', description: 'Inspector arriving at noon' },
];
test('generated HTML view executes shared initialization, query, message, command and update', async () => {
  await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
    const play = yield* HtmlPlay.make(Web, { records });
    yield* play.expect(Locator.text('0', { exact: true })).toExist();
    yield* play.expect(Locator.text('From query', { exact: true })).toExist();
    yield* play.click(HtmlLocator.role('button', { name: 'Increment' }));
    yield* play.expect(Locator.text('1', { exact: true })).toExist();
    const search = HtmlLocator.role('textbox', {name:'Search proof'});
    yield* play.type(search, 'east');
    yield* play.click(HtmlLocator.role('button',{name:/^East pavilion/u}));
    yield* play.expect(HtmlLocator.role('heading',{name:'East pavilion'})).toExist();
    yield* play.click(HtmlLocator.role('button',{name:'Close'}));
    yield* play.expect(search).toHaveValue('east');
    expect(play.root.all(HtmlLocator.role('button',{name:/^West annex/u}))).toHaveLength(0);
    yield* play.click(HtmlLocator.role('button', { name: 'Clear search' }));
    yield* play.expect(search).toHaveValue('');
    yield* play.expect(HtmlLocator.role('button', {name:/^West annex/u})).toExist();
  })).pipe(Effect.provide(TestHost.layer())));
});`;

test('a generated feature extends its shared behavior once and executes on the web host', async () => {
  const tree = await Workspace.workspace();
  Generator.addFeature(tree, { name: 'proof' });
  const modelFile = 'features/proof/model/proof.ts';
  tree.write(modelFile, extendModel(tree.read(modelFile, 'utf-8') ?? ''));
  tree.write('features/proof/web/extension.test.ts', webProof);
  const file = 'features/proof/web/proof-screen.ts';
  const source = tree.read(file, 'utf-8') ?? '';
  const imports = `import { Component } from 'effect/ui';\nimport { AsyncResult } from 'effect/reactivity';\n`;
  const additions = `button(h, { label: 'Increment', onPress: Message.Clicked() }), h.p.children(String(model.value)), AsyncResult.match(h.queries.info, { onInitial: () => null, onFailure: () => null, onSuccess: ({ value }) => h.p.children(value) })`;
  tree.write(
    file,
    imports +
      source
        .replace('Workspace.collection(h, {', additions + ', Workspace.collection(h, {')
        .replace(/\}\);\s*$/u, '}).pipe(Component.provide(ProofModel.proofLayers));\n'),
  );
  await Workspace.inFolder(
    tree,
    async (folder) => {
      await symlink(path.join(Workspace.root, 'node_modules'), path.join(folder, 'node_modules'));
      for (const name of ['design-system', 'sync']) {
        await symlink(
          path.join(Workspace.root, 'packages', name),
          path.join(folder, 'packages', name),
        );
      }
      await writeFile(
        path.join(folder, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: {
            paths: {
              '@features/proof/*': [path.join(folder, 'features/proof/*')],
              '@repo/*': [path.join(Workspace.root, 'packages/*')],
            },
          },
        }),
      );
      const run = Bun.spawnSync(
        [
          process.execPath,
          'test',
          '--preload',
          path.join(Workspace.root, 'tools/testing/stylex.ts'),
          '--tsconfig-override',
          path.join(folder, 'tsconfig.json'),
          path.join(folder, 'features/proof/web/extension.test.ts'),
        ],
        { cwd: folder },
      );
      expect({
        code: run.exitCode,
        output: run.stdout.toString() + run.stderr.toString(),
      }).toMatchObject({ code: 0 });
    },
    path.join(Workspace.root, '.data'),
  );
}, 60_000);
