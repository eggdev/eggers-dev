import * as Export from '@features/studio/model/resume-workbench-export';
import * as Bank from '@repo/bank/contract/bank';
import * as Credentials from '@repo/bank/contract/credentials';
import * as Tree from '@repo/bank/contract/tree';
import * as BankUi from '@repo/bank/ui/bank';
import * as Resume from '@repo/jobs/contract/resume';
import type * as ResumeDocument from '@repo/jobs/contract/resume-document';
import * as Publication from '@repo/jobs/contract/resume-publication';
import * as StudioQuery from '@repo/jobs/types/studio-query';
import * as JobsHttp from '@repo/jobs/ui/http';
import * as ResumeReturn from '@repo/jobs/ui/resume-return';
import { ProfileQuery } from '@repo/profile/ui/profile-query';
import * as Sync from '@repo/sync/ui/client';
import * as Http from '@repo/sync/ui/studio-http';
import { Clock, Effect, Option, Schema, Stream } from 'effect';
import { Command, UiSchema } from 'effect/ui';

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
const roleMark = Schema.Literals(['', 'primary', 'concurrent', 'early', 'omit']);
export const isMark = Schema.is(roleMark);
export const Operation = UiSchema.TaggedEnum({
  Write: { flagged: Schema.Boolean },
  EditLine: {
    index: Schema.Int,
    text: Schema.String,
    factIds: Schema.optionalKey(Schema.Array(Schema.String)),
    expectedUpdatedAt: Schema.String,
    action: Schema.optionalKey(Schema.Literals(['up', 'down', 'remove'])),
    targetIndex: Schema.optionalKey(Schema.Int),
  },
  Mark: {
    roleId: Schema.String,
    value: roleMark,
  },
  SaveVersion: {},
});
const confirmation = Schema.Literals(['', 'remove', 'regenerate', 'rewrite', 'discard']);
export const Message = UiSchema.TaggedEnum({
  Loaded: { id: Schema.String, resume: Schema.NullOr(resumeSchema), job: Schema.NullOr(jobDetail) },
  FailedRead: { id: Schema.String, error: Schema.String },
  Retry: {},
  BankChanged: { bank: bankRecordsSchema },
  ModelChanged: { connected: Schema.Boolean },
  Perform: { operation: Operation },
  Opened: { index: Schema.Int, text: Schema.optionalKey(Schema.String) },
  Restored: { draft: ResumeReturn.lineDraft },
  Closed: {},
  Edited: { text: Schema.String, factIds: Schema.optionalKey(Schema.Array(Schema.String)) },
  Confirm: { kind: confirmation },
  ToggleTools: {},
  ToggleBank: { roleId: Schema.String },
  Rewrite: {},
  Rewritten: { revision: Schema.Int, text: Schema.String, error: Schema.String },
  Online: { value: Schema.Boolean },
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
            EditLine: ({ _tag, ...edit }) => Sync.runCommand(Resume.editResume, { id, ...edit }),
            Mark: ({ roleId, value }) =>
              Effect.flatMap(Clock.currentTimeMillis, (now) =>
                BankUi.runBankCommand(Bank.editRole, {
                  id: roleId,
                  at: new Date(now).toISOString(),
                  resumeRole: value,
                }),
              ),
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

type RewriteLine = { readonly service: 'studio/RewriteLine' };
export const RewriteLine = Command.Service<RewriteLine>()('studio/RewriteLine', {
  args: { id: Schema.String, index: Schema.Int, updatedAt: Schema.String, revision: Schema.Int },
  success: Message,
});
export const rewriteLineLayer = RewriteLine.toLayer(
  Effect.map(
    Http.StudioHttp,
    (http) =>
      ({ id, index, updatedAt, revision }) =>
        JobsHttp.rewriteResumeLine(id, index, updatedAt).pipe(
          Effect.provideService(Http.StudioHttp, http),
          Effect.match({
            onSuccess: (text) => Message.Rewritten({ revision, text, error: '' }),
            onFailure: (error) => Message.Rewritten({ revision, text: '', error: error.message }),
          }),
        ),
  ),
);

export const ExportResume = Command.make(
  'studio/ExportResume',
  {
    args: { document: documentSchema, company: Schema.String, format: exportFormat },
  },
  ({ document, company, format }) =>
    Export.exportResumeStatus(document, company, format).pipe(
      Effect.map((status) => Message.Exported({ status })),
    ),
);

export const emptyBank: typeof bankRecordsSchema.Type = {
  roles: [],
  projects: [],
  facts: [],
  technologies: [],
  education: [],
  certifications: [],
};

export function readResume(id: string) {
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
  draft: Schema.NullOr(ResumeReturn.lineDraft),
  confirm: confirmation,
  tools: Schema.Boolean,
  bankRole: Schema.String,
  online: Schema.Boolean,
  remembered: Schema.Record(Schema.String, Schema.Literals(['', 'primary', 'concurrent', 'early'])),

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
