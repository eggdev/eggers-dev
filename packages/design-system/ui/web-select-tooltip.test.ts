import { expect, test } from 'bun:test';

import { TooltipControl } from '@repo/design-system/ui/web/internal/tooltip-control';
import { nativeSelect } from '@repo/design-system/ui/web/native-select';
import { Schema } from 'effect';
import { Html } from 'effect/ui/html';
import { HtmlScene } from 'effect/ui/html/testing';
import { Locator } from 'effect/ui/testing';

const SelectFixture = Html.component({
  name: 'NativeSelectKeyFixture',
  props: Schema.Struct({ selectKey: Schema.String }),
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: {},
  view: (h) =>
    nativeSelect(h, {
      key: h.props.selectKey,
      value: 'ca',
      children: [{ value: 'ca', label: 'Canada' }],
    }),
});

test('the native select uses the supplied key on its wrapper', () => {
  const scene = HtmlScene.start(SelectFixture, { selectKey: 'country' });
  expect(scene.view).toMatchObject({ elementKey: 'country' });
  scene.expect(Locator.tag('select')).toHaveValue('ca');
});

test('tooltip collision padding reaches the positioning kit and keeps its zero default', () => {
  const model = { open: true, exiting: false };
  const context = { owner: { path: 'tooltip', depth: 0 } };
  expect(TooltipControl.parts(model, { collisionPadding: 24 }, context)).toMatchObject({
    child: { props: { collisionPadding: 24 } },
  });
  expect(TooltipControl.parts(model, {}, context)).toMatchObject({
    child: { props: { collisionPadding: 0 } },
  });
});
