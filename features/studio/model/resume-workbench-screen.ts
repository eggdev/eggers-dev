import * as Export from '@features/studio/model/resume-workbench-export';
import type { Update } from '@repo/application/ui/update';
import * as Bank from '@repo/bank/contract/bank';
import * as Credentials from '@repo/bank/contract/credentials';
import * as Tree from '@repo/bank/contract/tree';
import * as BankUi from '@repo/bank/ui/bank';
import * as Resume from '@repo/jobs/contract/resume';
import * as Claims from '@repo/jobs/contract/resume-claims';
import * as ResumeDocument from '@repo/jobs/contract/resume-document';
import * as Publication from '@repo/jobs/contract/resume-publication';
import * as StudioQuery from '@repo/jobs/types/studio-query';
import * as JobsClient from '@repo/jobs/ui/client';
import * as JobsHttp from '@repo/jobs/ui/http';
import { ProfileQuery } from '@repo/profile/ui/profile-query';
import * as Sync from '@repo/sync/ui/client';
import { Effect, Option, Schema, Stream } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import { Command, Component, Subscription, UiSchema } from 'effect/ui';

export const exportFormat = Schema.Literals(['text', 'pdf', 'docx', 'md', 'clipboard']);
const bulletList = Schema.Array(Schema.String);
const documentShape = Schema.Struct({
  name: Schema.String,
  contact: bulletList,
  summary: bulletList,
  experience: Schema.Array(
    Schema.Struct({
      title: Schema.String,
      detail: Schema.String,
      bullets: bulletList,
    }),
  ),
  projects: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      detail: Schema.String,
      bullets: bulletList,
    }),
  ),
  education: Schema.Array(Schema.Struct({ school: Schema.String, detail: Schema.String })),
  certifications: bulletList,
  skills: Schema.Array(Schema.Struct({ label: Schema.String, names: bulletList })),
});
const documentSchema = Schema.declare<ResumeDocument.ResumeDocument>(Schema.is(documentShape));

export const bankRecordsSchema = Schema.Struct({
  roles: Schema.Array(Schema.declare(Bank.roleRecord.is)),
  projects: Schema.Array(Schema.declare(Bank.projectRecord.is)),
  facts: Schema.Array(Schema.declare(Bank.factRecord.is)),
  technologies: Schema.Array(Schema.declare(Bank.technologyRecord.is)),
  education: Schema.Array(Schema.declare(Credentials.educationRecord.is)),
  certifications: Schema.Array(Schema.declare(Credentials.certificationRecord.is)),
});

export const studioBankRecords = Stream.zipLatestAll(
  BankUi.bankRecords,
  BankUi.technologies,
  BankUi.credentials,
).pipe(
  Stream.map(([{ roles, projects, facts }, technologies, credentials]) => {
    const nodes = Tree.projectsIn(Tree.groupByRole(roles, projects, facts));
    return {
      roles,
      projects: nodes.map(({ project }) => project),
      facts: nodes.flatMap((node) => node.facts),
      technologies,
      ...credentials,
    };
  }),
);

export function syncResult(transactionId: string) {
  return Sync.ClientSync.pipe(
    Effect.flatMap((pool) => {
      let rejectionReason = '';
      return Sync.watchSnapshot(
        () => {
          const refusal = pool.lastRejection();
          if (refusal?.transactionId === transactionId) {
            rejectionReason = refusal.reason;
          }
          return { pending: pool.isPending(transactionId), error: rejectionReason };
        },
        (changed) => {
          const stops = [
            pool.onPending(changed),
            pool.onChange(changed),
            pool.watchRejection(changed),
          ];
          return () => {
            for (const stop of stops) {
              stop();
            }
          };
        },
      ).pipe(
        Stream.filter(({ pending }) => !pending),
        Stream.runHead,
        Effect.map(Option.match({ onNone: () => '', onSome: ({ error }) => error })),
      );
    }),
  );
}

export function generalResumeStatus(
  resume: Resume.Resume | undefined,
  sources: ReturnType<typeof Publication.publicResumeSourcesOf>,
) {
  if (resume?.state === 'writing') {
    return 'Writing…';
  }
  if (resume?.state === 'failed') {
    return 'Failed';
  }
  if (resume?.state !== 'ready') {
    return 'Not written yet';
  }
  if (Publication.publicResumeSectionsOf(resume, sources)) {
    return 'Published on your public page';
  }
  return sources.profile?.name
    ? 'No current public lines to download.'
    : 'Add your profile name to make the PDF public.';
}

const { jobDetail } = StudioQuery;
const resumeSchema = Schema.declare(Resume.resumeRecord.is);
export const Operation = UiSchema.TaggedEnum({
  Write: { flagged: Schema.Boolean },
  EditLine: {
    index: Schema.Int,
    text: Schema.String,
    factIds: Schema.optionalKey(Schema.Array(Schema.String)),
  },
  SaveVersion: {},
});
const lineDraft = Schema.Struct({
  text: Schema.String,
  original: Schema.String,
  revision: Schema.Int,
  submitted: Schema.Boolean,
});
export const Message = UiSchema.TaggedEnum({
  Loaded: { id: Schema.String, resume: Schema.NullOr(resumeSchema), job: Schema.NullOr(jobDetail) },
  FailedRead: { id: Schema.String, error: Schema.String },
  Retry: {},
  BankChanged: { bank: bankRecordsSchema },
  ModelChanged: { connected: Schema.Boolean },
  Perform: { operation: Operation },
  Edited: { index: Schema.Int, text: Schema.String, original: Schema.String },
  Commit: { index: Schema.Int, original: Schema.String, revision: Schema.Int },
  Completed: {
    id: Schema.String,
    index: Schema.NullOr(Schema.Int),
    revision: Schema.NullOr(Schema.Int),
    error: Schema.String,
  },
  ToggledFacts: { index: Schema.Int },
  ToggledVersions: {},
  ToggledVersion: { version: Schema.Int },
  ToggledAllPoints: {},
  ToggledAllKeywords: {},
  Export: { format: exportFormat, document: documentSchema, company: Schema.String },
  Exported: { status: Schema.String },
});
export type Message = typeof Message.Type;

export class ChangeResume extends Command.Service<ChangeResume>()('studio/ChangeResume', {
  args: { id: Schema.String, operation: Operation, revision: Schema.NullOr(Schema.Int) },
  success: Message,
  mode: 'queue',
}) {
  static readonly layer = this.toLayer(
    Effect.map(
      Sync.ClientSync,
      (client) => (args) =>
        Effect.gen(function* () {
          const { id, operation: request, revision } = args;
          const command = Operation.match(request, {
            Write: ({ flagged }) =>
              Sync.runCommand(Resume.writeResume, { id, allowFlagged: flagged }),
            EditLine: ({ index, text, factIds }) =>
              Sync.runCommand(Resume.editResume, {
                id,
                index,
                text,
                ...(factIds ? { factIds } : {}),
              }),
            SaveVersion: () => Sync.runCommand(Resume.saveResumeSnapshot, { id }),
          });
          const transactionId = yield* command;
          const error = yield* syncResult(transactionId);
          return Message.Completed({
            id,
            index: Operation.guards.EditLine(request) ? request.index : null,
            revision,
            error,
          });
        }).pipe(Effect.provideService(Sync.ClientSync, client)),
    ),
  );
}

const ExportResume = Command.make(
  'studio/ExportResume',
  {
    args: { document: documentSchema, company: Schema.String, format: exportFormat },
  },
  ({ document, company, format }) =>
    Export.exportResumeStatus(document, company, format).pipe(
      Effect.map((status) => Message.Exported({ status })),
    ),
);

const emptyBank: typeof bankRecordsSchema.Type = {
  roles: [],
  projects: [],
  facts: [],
  technologies: [],
  education: [],
  certifications: [],
};

const typingPause = '500 millis';
function readResume(id: string) {
  const read =
    id === Resume.generalResumeId
      ? JobsHttp.queryGeneralResume.pipe(
          Effect.map(({ resume }) => Message.Loaded({ id, resume, job: null })),
        )
      : JobsHttp.queryJob(id).pipe(
          Effect.map((job) => Message.Loaded({ id, resume: job.resume, job })),
        );
  return Effect.match(read, {
    onSuccess: (message) => message,
    onFailure: (error) => Message.FailedRead({ id, error: error.message }),
  });
}

export function sourcesOf(
  id: string,
  bank: typeof bankRecordsSchema.Type,
  profile: Parameters<typeof Publication.publicResumeSourcesOf>[1],
): ResumeDocument.ResumeSources {
  if (id === Resume.generalResumeId) {
    return Publication.publicResumeSourcesOf(bank, profile);
  }
  return {
    tree: Tree.groupByRole(bank.roles, bank.projects, bank.facts),
    technologies: bank.technologies,
    credentials: bank,
    profile,
  };
}

const propsSchema = Schema.Struct({
  resumeId: Schema.String,
  company: Schema.optionalKey(Schema.String),
  heading: Schema.optionalKey(Schema.String),
  pulseVersion: Schema.Int,
  initialJob: Schema.optionalKey(jobDetail),
  modelConnected: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
});
const modelSchema = Schema.Struct({
  read: Schema.NullOr(
    Schema.Struct({
      id: Schema.String,
      resume: Schema.NullOr(resumeSchema),
      job: Schema.NullOr(jobDetail),
    }),
  ),
  readError: Schema.String,
  actionError: Schema.String,
  exportStatus: Schema.String,
  refresh: Schema.Int,
  bank: bankRecordsSchema,
  connected: Schema.Boolean,
  drafts: Schema.Record(Schema.String, lineDraft),
  revision: Schema.Int,
  facts: Schema.Array(Schema.Int),
  versions: Schema.Boolean,
  version: Schema.NullOr(Schema.Int),
  showAllPoints: Schema.Boolean,
  showAllKeywords: Schema.Boolean,
  writingPhase: Schema.Literals(['idle', 'requesting', 'waiting']),
});
export type Model = typeof modelSchema.Type;

export const definition = {
  name: 'ResumeWorkbench',
  props: propsSchema,
  model: modelSchema,
  message: Message,
  queries: { profile: { query: ProfileQuery, args: () => ({}) } },
};

const component = Component.define(definition);

function nextWritingPhaseOnLoad(
  resume: Resume.Resume | null,
  current: Model['writingPhase'],
): Model['writingPhase'] {
  if (resume?.state === 'writing') {
    return 'waiting';
  }
  return current === 'waiting' ? 'idle' : current;
}

function nextWritingPhaseOnComplete(
  error: string,
  index: number | null,
  current: Model['writingPhase'],
): Model['writingPhase'] {
  if (error === '') {
    return current === 'requesting' && index === null ? 'waiting' : current;
  }
  return 'idle';
}

export const logic = {
  init: component.init(({ props }) => ({
    read: props.initialJob
      ? { id: props.resumeId, resume: props.initialJob.resume, job: props.initialJob }
      : null,
    readError: '',
    actionError: '',
    exportStatus: '',
    refresh: 0,
    bank: emptyBank,
    connected: props.modelConnected !== false,
    drafts: {},
    revision: 0,
    facts: [],
    versions: false,
    version: null,
    showAllPoints: false,
    showAllKeywords: false,
    writingPhase: 'idle',
  })),
  subscriptions: component.subscriptions(({ props, model }) => [
    Subscription.make('resume', [props.resumeId, props.pulseVersion, model.refresh], ([id]) =>
      Stream.fromEffect(readResume(id)),
    ),
    Subscription.make(
      'resume-bank',
      studioBankRecords.pipe(Stream.map((bank) => Message.BankChanged({ bank }))),
    ),
    Subscription.make(
      'resume-model',
      JobsClient.modelConnected.pipe(
        Stream.map((connected) => Message.ModelChanged({ connected: connected !== false })),
      ),
    ),
    ...Object.entries(model.drafts).map(
      ([index, draft]) =>
        !draft.submitted &&
        Subscription.make('resume-line-save', [props.resumeId, index, draft.revision], () =>
          Stream.fromEffect(
            Effect.as(
              Effect.sleep(typingPause),
              Message.Commit({
                index: Number(index),
                original: draft.original,
                revision: draft.revision,
              }),
            ),
          ),
        ),
    ),
  ]),
  update: {
    Loaded: ($: Update<typeof component>, { id, resume, job }: typeof Message.cases.Loaded.Type) =>
      id === $.props.resumeId
        ? $.evolve({
            read: { id, resume, job },
            readError: '',
            writingPhase: nextWritingPhaseOnLoad(resume, $.model.writingPhase),
          })
        : $,

    FailedRead: (
      $: Update<typeof component>,
      { id, error }: typeof Message.cases.FailedRead.Type,
    ) => (id === $.props.resumeId ? $.evolve({ readError: error, writingPhase: 'idle' }) : $),

    Retry: ($: Update<typeof component>) => $.evolve({ readError: '', refresh: (n) => n + 1 }),

    BankChanged: ($: Update<typeof component>, { bank }: typeof Message.cases.BankChanged.Type) =>
      $.evolve({ bank }),

    ModelChanged: (
      $: Update<typeof component>,
      { connected }: typeof Message.cases.ModelChanged.Type,
    ) => $.evolve({ connected }),

    Perform: ($: Update<typeof component>, { operation }: typeof Message.cases.Perform.Type) =>
      $.evolve({
        actionError: '',
        ...(Operation.guards.Write(operation) ? { writingPhase: 'requesting' as const } : {}),
      }).run(ChangeResume.make({ id: $.props.resumeId, operation, revision: null })),

    Edited: (
      $: Update<typeof component>,
      { index, text, original }: typeof Message.cases.Edited.Type,
    ) => {
      const revision = $.model.revision + 1;
      return $.evolve({
        revision,
        drafts: (drafts) => ({
          ...drafts,
          [index]: { text, original, revision, submitted: false },
        }),
      });
    },

    Commit: (
      $: Update<typeof component>,
      { index, original, revision }: typeof Message.cases.Commit.Type,
    ) => {
      const draft = $.model.drafts[index];
      const resume = $.model.read?.resume;
      const line = resume?.lines[index];
      const profile = Option.getOrUndefined(AsyncResult.value($.queries.profile));
      const sources = sourcesOf($.props.resumeId, $.model.bank, profile);
      if (
        !draft ||
        draft.submitted ||
        draft.revision !== revision ||
        line?.text !== original ||
        resume?.state === 'writing'
      ) {
        return $;
      }
      const text = draft.text.trim();
      if (
        text === original ||
        !text ||
        Claims.claimProblem(text, ResumeDocument.groundingFrom(sources).sourcesOf(line) ?? [])
      ) {
        return $;
      }
      return $.evolve({
        actionError: '',
        drafts: (drafts) => ({ ...drafts, [index]: { ...draft, submitted: true } }),
      }).run(
        ChangeResume.make({
          id: $.props.resumeId,
          operation: Operation.EditLine({ index, text }),
          revision,
        }),
      );
    },

    Completed: (
      $: Update<typeof component>,
      { id, index, revision, error }: typeof Message.cases.Completed.Type,
    ) => {
      if (id !== $.props.resumeId) {
        return $;
      }
      const drafts = Object.fromEntries(
        Object.entries($.model.drafts).filter(
          ([key, draft]) => Number(key) !== index || draft.revision !== revision,
        ),
      );
      const writingPhase = nextWritingPhaseOnComplete(error, index, $.model.writingPhase);
      return $.evolve({ drafts, actionError: error, refresh: (n) => n + 1, writingPhase });
    },

    ToggledFacts: (
      $: Update<typeof component>,
      { index }: typeof Message.cases.ToggledFacts.Type,
    ) =>
      $.evolve({
        facts: (open) =>
          open.includes(index) ? open.filter((item) => item !== index) : [...open, index],
      }),

    ToggledVersions: ($: Update<typeof component>) => $.evolve({ versions: (shown) => !shown }),

    ToggledVersion: (
      $: Update<typeof component>,
      { version }: typeof Message.cases.ToggledVersion.Type,
    ) => $.evolve({ version: (open) => (open === version ? null : version) }),

    ToggledAllPoints: ($: Update<typeof component>) => $.evolve({ showAllPoints: (open) => !open }),

    ToggledAllKeywords: ($: Update<typeof component>) =>
      $.evolve({ showAllKeywords: (open) => !open }),

    Export: ($: Update<typeof component>, args: typeof Message.cases.Export.Type) =>
      $.run(ExportResume.make(args)),

    Exported: ($: Update<typeof component>, { status }: typeof Message.cases.Exported.Type) =>
      $.evolve({ exportStatus: status }),
  },
};
