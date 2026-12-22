import type { ShowFailure } from '@repo/application/ui/client';
import { button } from '@repo/design-system/ui/web/button';
import { screen } from '@repo/design-system/ui/web/screen';
import { text } from '@repo/design-system/ui/web/text';
import { Effect, Layer, Schema } from 'effect';
import { UiSchema } from 'effect/ui';
import { BrowserHost, Html } from 'effect/ui/html';

const StartFailureMessage = UiSchema.TaggedEnum({
  ClickedRetry: {},
});

const StartFailureEvent = UiSchema.TaggedEnum({
  Retry: {},
});

const StartFailure = Html.component({
  name: 'StartFailure',
  props: Schema.Struct({ reason: Schema.String }),
  model: Schema.Null,
  message: StartFailureMessage,
  events: StartFailureEvent,
}).make({
  init: () => null,
  update: {
    ClickedRetry: ($) => $.emit(StartFailureEvent.Retry()),
  },
  view: (h) =>
    screen(h).children(
      text(h)
        .attr('role', 'alert')
        .children(`The studio could not start or ended your session. ${h.props.reason}`),
      button(h, {
        label: 'Try again',
        variant: 'primary',
        onPress: StartFailureMessage.ClickedRetry(),
      }),
    ),
});

/** Shows the Studio start or sign-out failure in the mount element. */
export const showStartFailure =
  (element: Element): ShowFailure<never> =>
  (reason, retry) =>
    BrowserHost.mount(StartFailure, { reason }, element, { onEmit: retry }).pipe(
      Layer.launch,
      Effect.forkScoped,
    );
