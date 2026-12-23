import * as Studio from '@features/studio/gate';
import * as Evidence from '@features/studio/model/job-evidence';
import * as Work from '@features/studio/model/jobs-screen';
import type { Update } from '@repo/application/ui/update';
import * as Bank from '@repo/bank/contract/bank';
import * as BankClient from '@repo/bank/ui/bank';
import * as Applications from '@repo/jobs/contract/applications';
import * as ApplyGuide from '@repo/jobs/contract/apply-guide';
import * as Boards from '@repo/jobs/contract/boards';
import * as Fit from '@repo/jobs/contract/fit-jobs';
import * as Interview from '@repo/jobs/contract/interview-prep';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Sources from '@repo/jobs/contract/sources';
import * as Query from '@repo/jobs/types/studio-query';
import * as JobsClient from '@repo/jobs/ui/client';
import * as JobsHttp from '@repo/jobs/ui/http';
import { Effect, Schema, Stream } from 'effect';
import { Command, Component, Subscription, UiSchema } from 'effect/ui';

const contactKind = Schema.Literals(Applications.contactKinds);
const contact = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  kind: contactKind,
  email: Schema.String,
  profileUrl: Schema.String,
  notes: Schema.String,
  lastContactedAt: Schema.String,
});
export const contactFields = [
  { field: 'name', label: 'Contact name', type: 'text', max: Applications.applicationLimits.name },
  {
    field: 'email',
    label: 'Contact email',
    type: 'email',
    max: Applications.applicationLimits.email,
  },
  {
    field: 'profileUrl',
    label: 'Profile link',
    type: 'url',
    max: Applications.applicationLimits.link,
  },
  {
    field: 'lastContactedAt',
    label: 'Last contacted on',
    type: 'date',
    max: Applications.applicationLimits.time,
  },
] satisfies ReadonlyArray<{
  readonly field: 'name' | 'email' | 'profileUrl' | 'lastContactedAt';
  readonly label: string;
  readonly type: string;
  readonly max: number;
}>;

const emptyContact = {
  id: '',
  name: '',
  kind: 'recruiter',
  email: '',
  profileUrl: '',
  notes: '',
  lastContactedAt: '',
} satisfies typeof contact.Type;
const watch = Schema.declare(Jobs.watchedCompanyRecord.is);
const howApplied = Schema.Literals(['', ...Applications.howApplied]);
const dates = Schema.Literals(['appliedAt', 'followUpAt', 'notes']);
const ownField = Schema.Literals(['title', 'company', 'place', 'url', 'posting']);
const actions = UiSchema.TaggedEnum({
  Stage: { id: Schema.String, stage: Work.stageSchema },
  Watch: { name: Schema.String, boardUrl: Schema.String },
  Rate: { id: Schema.String },
  Prep: { id: Schema.String, allowFlagged: Schema.Boolean },
  Guide: { company: Schema.String, jobUrl: Schema.String },
  ApplicationDate: { id: Schema.String, field: dates, value: Schema.String },
  ApplicationMethod: { id: Schema.String, appliedVia: howApplied },
  FollowUp: { id: Schema.String },
  SaveContact: { jobId: Schema.String, contact },
  Contacted: { id: Schema.String },
  RemoveContact: { id: Schema.String },
  EditJob: { id: Schema.String, field: ownField, value: Schema.String },
  Delete: { id: Schema.String },
  CopyNote: { note: Schema.String },
});

const noStatus = {
  job: '',
  fit: '',
  prep: '',
  application: '',
  contacts: '',
  notes: '',
  posting: '',
  delete: '',
};
const actionStatus = Schema.Struct({
  job: Schema.String,
  fit: Schema.String,
  prep: Schema.String,
  application: Schema.String,
  contacts: Schema.String,
  notes: Schema.String,
  posting: Schema.String,
  delete: Schema.String,
});

const actionSections = {
  Stage: 'job',
  Watch: 'job',
  Rate: 'fit',
  Prep: 'prep',
  Guide: 'application',
  ApplicationDate: 'application',
  ApplicationMethod: 'application',
  FollowUp: 'application',
  SaveContact: 'contacts',
  Contacted: 'contacts',
  RemoveContact: 'contacts',
  EditJob: 'posting',
  Delete: 'delete',
  CopyNote: 'prep',
} satisfies globalThis.Record<(typeof actions.Type)['_tag'], keyof typeof noStatus>;

function statusSection(action: typeof actions.Type): keyof typeof noStatus {
  return action._tag === 'ApplicationDate' && action.field === 'notes'
    ? 'notes'
    : actionSections[action._tag];
}

export function applicationDate(raw: string) {
  if (raw === '') {
    return '';
  }
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(raw)) {
    return null;
  }
  const date = new Date(`${raw}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw
    ? null
    : date.toISOString();
}

export function watchBoard(job: Jobs.Job, watches: ReadonlyArray<Jobs.WatchedCompany>) {
  const board = Boards.boardOf(job.url) ?? Sources.boardOfJob(job);
  if (!board || !job.company.trim()) {
    return '';
  }
  const boardUrl = Boards.boardUrlOf(board);
  return watches.some((item) => item.boardUrl.toLowerCase() === boardUrl.toLowerCase())
    ? ''
    : boardUrl;
}

class SaveJob extends Command.Service<SaveJob>()('StudioJobs/SaveJob', {
  args: { action: actions },
  success: Schema.String,
  mode: 'queue',
}) {
  static readonly layer = this.toLayer(
    Work.withSyncClient(({ action }) =>
      actions.match(action, {
        Stage: ({ id, stage }) => Work.runStudioCommand(Jobs.setStage, { id, stage }),
        Watch: ({ name, boardUrl }) => Work.runStudioCommand(Jobs.addCompany, { name, boardUrl }),
        Rate: ({ id }) => Work.runStudioCommand(Fit.rateJob, { id }),
        Prep: ({ id, allowFlagged }) =>
          Work.runStudioCommand(Interview.writeInterviewPrep, { id, allowFlagged }),
        Guide: ({ company, jobUrl }) =>
          Work.runStudioCommand(ApplyGuide.checkCompanyApply, { company, jobUrl, force: true }),
        ApplicationDate: ({ id, field, value }) => {
          const next = field === 'notes' ? value : applicationDate(value);
          return next === null
            ? Effect.succeed('Enter a valid date.')
            : Work.runStudioCommand(Applications.editApplication, { id, [field]: next });
        },
        ApplicationMethod: ({ id, appliedVia }) =>
          Work.runStudioCommand(Applications.editApplication, { id, appliedVia }),
        FollowUp: ({ id }) =>
          Work.runStudioCommand(Applications.editApplication, {
            id,
            followUpInDays: Applications.followUpDays,
          }),
        SaveContact: ({ jobId, contact: item }) => {
          const { id, ...raw } = item;
          const input = {
            ...raw,
            name: raw.name.trim(),
            email: raw.email.trim(),
            profileUrl: raw.profileUrl.trim(),
          };
          const problem = Applications.contactProblem(input);
          const date = applicationDate(input.lastContactedAt);
          if (problem || date === null) {
            return Effect.succeed(problem || 'Enter a valid contact date.');
          }
          return id
            ? Work.runStudioCommand(Applications.editContact, {
                id,
                ...input,
                lastContactedAt: date,
              })
            : Work.runStudioCommand(Applications.addContact, {
                jobId,
                ...input,
                lastContactedAt: date,
              });
        },
        Contacted: ({ id }) =>
          Work.runStudioCommand(Applications.editContact, { id, contactedNow: true }),
        RemoveContact: ({ id }) => Work.runStudioCommand(Applications.removeContact, { id }),
        EditJob: ({ id, field, value }) =>
          field === 'url' && value.trim() && !Boards.isWebAddress(value)
            ? Effect.succeed('Paste the whole link, starting with https://.')
            : Work.runStudioCommand(Jobs.editJob, { id, [field]: value }),
        Delete: ({ id }) => Work.runStudioCommand(Jobs.deleteJob, { id }),
        CopyNote: ({ note }) =>
          Effect.tryPromise({
            try: () => globalThis.navigator.clipboard.writeText(note),
            catch: () => new Error('clipboard'),
          }).pipe(
            Effect.match({
              onSuccess: () => 'Note copied.',
              onFailure: () => 'Could not copy automatically. Select the text below.',
            }),
          ),
      }),
    ),
  );
}

const roleSchema = Schema.declare(Bank.roleRecord.is);
const projectSchema = Schema.declare(Bank.projectRecord.is);
const factSchema = Schema.declare(Bank.factRecord.is);
const techSchema = Schema.declare(Bank.technologyRecord.is);

const bankSnapshotSchema = Schema.Struct({
  roles: Schema.Array(roleSchema),
  projects: Schema.Array(projectSchema),
  facts: Schema.Array(factSchema),
});

export const Message = UiSchema.TaggedEnum({
  Received: { id: Schema.String, data: Schema.NullOr(Query.jobDetail), problem: Schema.String },
  WatchRead: { companies: Schema.Array(watch) },
  BankRead: { bank: bankSnapshotSchema },
  TechRead: { technologies: Schema.Array(techSchema) },
  ConnectionRead: { connected: Schema.NullOr(Schema.Boolean) },
  ClockRead: { now: Schema.Number },
  Retried: {},
  Action: { action: actions },
  Saved: { problem: Schema.String, action: actions },
  CopyNoteRequested: { note: Schema.String },
  NoteCopied: { status: Schema.String },
  EditContact: { contact: Schema.NullOr(contact) },
  ContactTyped: {
    field: Schema.Literals(['name', 'email', 'profileUrl', 'notes', 'lastContactedAt']),
    value: Schema.String,
  },
  ContactKind: { kind: contactKind },
  ContactCanceled: {},
  ConfirmDelete: { open: Schema.Boolean },
});

const model = Schema.Struct({
  id: Schema.String,
  data: Schema.NullOr(Query.jobDetail),
  problem: Schema.String,
  revision: Schema.Int,
  watches: Schema.Array(watch),
  bank: bankSnapshotSchema,
  technologies: Schema.Array(techSchema),
  connected: Schema.NullOr(Schema.Boolean),
  now: Schema.Number,
  copiedNote: Schema.String,
  contact: Schema.NullOr(contact),
  confirmDelete: Schema.Boolean,
  pending: Schema.Int,
  status: actionStatus,
});
export const definition = {
  name: 'JobScreen',
  props: Schema.Struct({ jobId: Schema.String, pulseVersion: Schema.Int }),
  model,
  message: Message,
};
const component = Component.define(definition);
export const layers = [SaveJob.layer, Work.actionLayer];
export { actions };

export const logic = {
  init: component.init(() => ({
    id: '',
    data: null,
    problem: '',
    revision: 0,
    watches: [],
    bank: { roles: [], projects: [], facts: [] },
    technologies: [],
    connected: null,
    now: 0,
    copiedNote: '',
    contact: null,
    confirmDelete: false,
    pending: 0,
    status: noStatus,
  })),
  update: {
    Received: (
      $: Update<typeof component>,
      { id, data, problem }: typeof Message.cases.Received.Type,
    ) =>
      id === $.props.jobId
        ? $.evolve({
            id,
            data:
              data ??
              (id === $.model.id && problem === 'Could not read this job.' ? $.model.data : null),
            problem,
            ...(id === $.model.id
              ? {}
              : { contact: null, confirmDelete: false, status: noStatus, copiedNote: '' }),
          })
        : $,
    WatchRead: ($: Update<typeof component>, { companies }: typeof Message.cases.WatchRead.Type) =>
      $.evolve({ watches: companies }),
    BankRead: ($: Update<typeof component>, { bank }: typeof Message.cases.BankRead.Type) =>
      $.evolve({ bank }),
    TechRead: ($: Update<typeof component>, { technologies }: typeof Message.cases.TechRead.Type) =>
      $.evolve({ technologies }),
    ConnectionRead: (
      $: Update<typeof component>,
      { connected }: typeof Message.cases.ConnectionRead.Type,
    ) => $.evolve({ connected }),
    ClockRead: ($: Update<typeof component>, { now }: typeof Message.cases.ClockRead.Type) =>
      $.evolve({ now }),
    CopyNoteRequested: (
      $: Update<typeof component>,
      { note }: typeof Message.cases.CopyNoteRequested.Type,
    ) =>
      $.run(
        SaveJob.make({ action: actions.CopyNote({ note }) }).pipe(
          Command.map((status) => Message.NoteCopied({ status })),
        ),
      ),
    NoteCopied: ($: Update<typeof component>, { status }: typeof Message.cases.NoteCopied.Type) =>
      $.evolve({ copiedNote: status }),
    Retried: ($: Update<typeof component>) =>
      $.evolve({ revision: $.model.revision + 1, problem: '' }),
    Action: ($: Update<typeof component>, { action }: typeof Message.cases.Action.Type) =>
      $.evolve({
        pending: $.model.pending + 1,
        status: { ...$.model.status, [statusSection(action)]: 'Saving…' },
      }).run(
        SaveJob.make({ action }).pipe(Command.map((problem) => Message.Saved({ problem, action }))),
      ),
    Saved: ($: Update<typeof component>, { problem, action }: typeof Message.cases.Saved.Type) => {
      const updated = $.evolve({
        pending: Math.max(0, $.model.pending - 1),
        status: { ...$.model.status, [statusSection(action)]: problem || 'All changes saved' },
        revision: $.model.revision + 1,
        ...(!problem && action._tag === 'SaveContact' ? { contact: null } : {}),
      });
      return !problem && action._tag === 'Delete' && action.id === $.props.jobId
        ? updated.run(Work.navigate(Studio.studioPaths.jobs))
        : updated;
    },
    EditContact: ($: Update<typeof component>, change: typeof Message.cases.EditContact.Type) =>
      $.evolve({ contact: change.contact ?? emptyContact }),
    ContactTyped: (
      $: Update<typeof component>,
      { field, value }: typeof Message.cases.ContactTyped.Type,
    ) => ($.model.contact ? $.evolve({ contact: { ...$.model.contact, [field]: value } }) : $),
    ContactKind: ($: Update<typeof component>, { kind }: typeof Message.cases.ContactKind.Type) =>
      $.model.contact ? $.evolve({ contact: { ...$.model.contact, kind } }) : $,
    ContactCanceled: ($: Update<typeof component>) => $.evolve({ contact: null }),
    ConfirmDelete: (
      $: Update<typeof component>,
      { open }: typeof Message.cases.ConfirmDelete.Type,
    ) => $.evolve({ confirmDelete: open }),
  },
  subscriptions: component.subscriptions(({ props, model: state }) => [
    Subscription.make('studio-job', [props.jobId, props.pulseVersion, state.revision], () =>
      Stream.fromEffect(
        JobsHttp.queryJob(props.jobId).pipe(
          Effect.match({
            onSuccess: (data) => Message.Received({ id: props.jobId, data, problem: '' }),
            onFailure: (error) =>
              Message.Received({
                id: props.jobId,
                data: null,
                problem:
                  error.status === 404
                    ? 'This job is not in your list'
                    : 'Could not read this job.',
              }),
          }),
        ),
      ),
    ),
    Subscription.make(
      'studio-job-watches',
      JobsClient.watchedCompanies.pipe(Stream.map((companies) => Message.WatchRead({ companies }))),
    ),
    Subscription.make(
      'studio-job-bank',
      BankClient.bank.pipe(
        Stream.map((tree) => {
          const flat = Evidence.bankRecordsFromTree(tree, []);
          return Message.BankRead({
            bank: { roles: flat.roles, projects: flat.projects, facts: flat.facts },
          });
        }),
      ),
    ),
    Subscription.make(
      'studio-job-technologies',
      BankClient.technologies.pipe(
        Stream.map((technologies) => Message.TechRead({ technologies })),
      ),
    ),
    Subscription.make(
      'studio-job-model-connected',
      JobsClient.modelConnected.pipe(
        Stream.map((connected) => Message.ConnectionRead({ connected: connected ?? null })),
      ),
    ),
    Subscription.make(
      'studio-job-clock',
      Work.minuteClock.pipe(Stream.map((now) => Message.ClockRead({ now }))),
    ),
  ]),
};
