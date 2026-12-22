import * as Studio from '@features/studio/gate';
import * as Work from '@features/studio/model/jobs-screen';
import type { Update } from '@repo/application/ui/update';
import * as Boards from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import { Effect, Schema } from 'effect';
import * as SecureRandom from 'effect/crypto/SecureRandom';
import { Command, Component, UiSchema } from 'effect/ui';

export const draft = Schema.Struct({
  url: Schema.String,
  title: Schema.String,
  company: Schema.String,
  place: Schema.String,
  posting: Schema.String,
});

export function manualJobInput(values: typeof draft.Type) {
  const url = values.url.trim();
  const board = Boards.boardOf(url);
  const read = Boolean(board?.postingId);
  const company = values.company.trim();
  const title = values.title.trim();
  const input = {
    url: read ? `https://${url.replace(/^https?:\/\//iu, '')}` : url,
    read,
    company,
    title,
    place: values.place.trim(),
    posting: values.posting.trim(),
  };
  if (url && !read && !Boards.isWebAddress(url)) {
    return { input, problem: 'Paste the whole link, starting with https://.' };
  }
  return {
    input,
    problem: read || title || company ? '' : 'Type the title or the company of the job.',
  };
}

export function linkNote(value: string) {
  const board = Boards.boardOf(value.trim());
  if (board?.postingId) {
    return `The studio reads this posting from ${Boards.providerNames[board.provider]}. The fields below are optional; what you type there stays.`;
  }
  if (board) {
    return 'This link opens a whole job board. To watch it, add it on the watching screen. For one job, paste the link to its posting.';
  }
  return value.trim()
    ? `The studio cannot read this link, so it keeps the fields you type and the link. It reads postings on ${Boards.supportedBoards}.`
    : 'With no link, type at least the title or the company.';
}

export const newJobId = Effect.flatMap(SecureRandom.SecureRandom, (random) => random.uuidV4()).pipe(
  Effect.provide(SecureRandom.layerWebCrypto),
);

const NewJobResult = Schema.Struct({ id: Schema.String, problem: Schema.String });
class AddJob extends Command.Service<AddJob>()('StudioJobs/AddManual', {
  args: draft.fields,
  success: NewJobResult,
}) {
  static readonly layer = this.toLayer(
    Work.withSyncClient((values) =>
      Effect.gen(function* () {
        const id = yield* newJobId;
        const { input, problem } = manualJobInput(values);
        return {
          id,
          problem: problem || (yield* Work.runStudioCommand(Jobs.addJob, { id, ...input })),
        };
      }),
    ),
  );
}

export const Message = UiSchema.TaggedEnum({
  Typed: {
    field: Schema.Literals(['url', 'company', 'title', 'place', 'posting']),
    value: Schema.String,
  },
  Submitted: {},
  Finished: NewJobResult.fields,
});

export const definition = {
  name: 'JobAddScreen',
  props: Schema.Struct({ pulseVersion: Schema.Int }),
  model: Schema.Struct({ draft, pending: Schema.Boolean, problem: Schema.String }),
  message: Message,
};
const component = Component.define(definition);

export const logic = {
  init: component.init(() => ({
    draft: { url: '', title: '', company: '', place: '', posting: '' },
    pending: false,
    problem: '',
  })),
  update: {
    Typed: ($: Update<typeof component>, { field, value }: typeof Message.cases.Typed.Type) =>
      $.evolve({ draft: { ...$.model.draft, [field]: value }, problem: '' }),
    Submitted: ($: Update<typeof component>) => {
      if ($.model.pending) {
        return $;
      }
      const { problem } = manualJobInput($.model.draft);
      return problem
        ? $.evolve({ problem })
        : $.evolve({ pending: true, problem: '' }).run(
            AddJob.make($.model.draft).pipe(Command.map(Message.Finished)),
          );
    },
    Finished: ($: Update<typeof component>, { id, problem }: typeof Message.cases.Finished.Type) =>
      problem
        ? $.evolve({ pending: false, problem })
        : $.run(Work.navigate(Studio.studioPaths.job(id))),
  },
};

export const layers = [AddJob.layer, Work.actionLayer];
