import '@/global.css';
import { Effect, Layer, Schema } from 'effect';
import { Component, UiSchema } from 'effect/ui';
import { BrowserHost, Html } from 'effect/ui/html';

const Proposal = import.meta.env.DEV
  ? Component.lazy('ResumeWorkbenchProposal', async () => {
      const module = await import('@/src/proposals/resume-workbench');
      return module.ResumeWorkbenchProposal;
    })
  : undefined;

const mount = document.querySelector('#proposal');
if (Proposal && mount) {
  const Gallery = Html.component({
    name: 'ResumeWorkbenchGallery',
    props: Schema.Struct({}),
    model: Schema.Null,
    message: UiSchema.TaggedEnum({}),
  }).make({
    init: () => null,
    update: {},
    view: (h) => h.div.children(Proposal(h, {})),
  });
  BrowserHost.mount(Gallery, Effect.succeed({}), mount).pipe(Layer.launch, Effect.runFork);
}
