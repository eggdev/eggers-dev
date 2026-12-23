import * as Workbench from '@features/studio/model/resume-workbench-screen';
import type { Update } from '@repo/application/ui/update';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Technology from '@repo/bank/contract/technology-rollup';
import * as LinkedIn from '@repo/jobs/contract/linkedin';
import * as Sources from '@repo/jobs/contract/linkedin-sources';
import * as Career from '@repo/jobs/contract/resume-career';
import * as JobsClient from '@repo/jobs/ui/client';
import { ProfileQuery } from '@repo/profile/ui/profile-query';
import * as Sync from '@repo/sync/ui/client';
import { Effect, Option, Schema, Stream } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import { Command, Component, Head, Subscription, UiSchema } from 'effect/ui';

const copySchema = Schema.declare(LinkedIn.linkedinRecord.is);
const fieldSchema = Schema.Struct({
  section: Schema.Literals(['headline', 'about', 'entry']),
  roleId: Schema.optionalKey(Schema.String),
});
const draftSchema = Schema.Struct({
  field: fieldSchema,
  value: Schema.String,
  initial: Schema.String,
  revision: Schema.Int,
  sent: Schema.Boolean,
});

export const Message = UiSchema.TaggedEnum({
  Hydrated: { hydrated: Schema.Boolean },
  CopyChanged: { copy: Schema.NullOr(copySchema) },
  BankChanged: { bank: Workbench.bankRecordsSchema },
  Write: {},
  WriteFinished: { error: Schema.String },
  Edited: { field: fieldSchema, value: Schema.String, initial: Schema.String },
  Save: { key: Schema.String, revision: Schema.Int },
  Saved: { key: Schema.String, revision: Schema.Int, error: Schema.String },
  Copy: { text: Schema.String, name: Schema.String },
  Copied: { status: Schema.String },
});
export type Message = typeof Message.Type;
export type Field = typeof fieldSchema.Type;

export const fieldKey = ({ section, roleId }: Field) => (roleId ? `entry:${roleId}` : section);

const editArgs = Schema.Struct({ field: fieldSchema, text: Schema.String, revision: Schema.Int });

export class ChangeLinkedIn extends Command.Service<ChangeLinkedIn>()('studio/ChangeLinkedIn', {
  args: { intent: Schema.Literals(['write', 'edit']), edit: Schema.optionalKey(editArgs) },
  success: Message,
  mode: 'queue',
  group: ['intent'],
}) {
  static readonly layer = this.toLayer(
    Effect.map(Sync.ClientSync, (pool) => ({ edit }) => {
      const change = edit
        ? JobsClient.runCommand(LinkedIn.editLinkedIn, { ...edit.field, text: edit.text })
        : JobsClient.runCommand(LinkedIn.writeLinkedIn, {});
      return change.pipe(
        Effect.flatMap(Workbench.syncResult),
        Effect.map((error) =>
          edit
            ? Message.Saved({ key: fieldKey(edit.field), revision: edit.revision, error })
            : Message.WriteFinished({ error }),
        ),
        Effect.provideService(Sync.ClientSync, pool),
      );
    }),
  );
}

const CopyLinkedIn = Command.make(
  'studio/CopyLinkedIn',
  {
    args: { text: Schema.String, name: Schema.String },
  },
  ({ text, name }) =>
    Effect.tryPromise({
      try: () => globalThis.navigator.clipboard.writeText(text),
      catch: () => 'The browser could not copy. Select the text and copy it.',
    }).pipe(
      Effect.match({
        onSuccess: () => Message.Copied({ status: `${name} copied.` }),
        onFailure: (status) => Message.Copied({ status }),
      }),
    ),
);

export function linkedInStatus(
  copy: LinkedIn.LinkedIn | undefined,
  removed: boolean,
  stale: boolean,
) {
  if (copy?.state === 'writing') {
    return 'Writing…';
  }
  if (removed) {
    return 'Rewrite needed. A source behind this copy was removed or marked private.';
  }
  if (copy?.state === 'failed') {
    return 'Failed';
  }
  if (copy?.state === 'ready') {
    return stale ? 'Ready, bank changed since this was written' : 'Ready';
  }
  return 'Not written yet';
}

const emptyBank: typeof Workbench.bankRecordsSchema.Type = {
  roles: [],
  projects: [],
  facts: [],
  technologies: [],
  education: [],
  certifications: [],
};

type Profile = Parameters<typeof Sources.linkedInProfileOf>[0];

export function sourceState(
  bank: typeof Workbench.bankRecordsSchema.Type | null,
  profile: Profile,
  copy: LinkedIn.LinkedIn | undefined,
) {
  const publicBank = Sources.linkedInBankOf(bank ?? emptyBank);
  const profileLines = Sources.linkedInProfileOf(profile);
  const version = copy?.bankVersion;
  return {
    bank: publicBank,
    profile: profileLines,
    removed: Boolean(version && Sources.linkedInSourcesRemoved(publicBank, version)),
    stale: Boolean(version && !Sources.linkedInVersionMatches(publicBank, profileLines, version)),
  };
}

function dateLabel(value: string) {
  const [short, long] = Career.monthWords(value);
  const text = long ?? short ?? value;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function datesOf(role: ReturnType<typeof Sources.linkedInRolesOf>[number]['role']) {
  return role.start || role.end
    ? [dateLabel(role.start), dateLabel(role.end) || 'Present'].filter(Boolean).join(' – ')
    : '';
}

export const summaryFields: ReadonlyArray<{
  readonly section: 'headline' | 'about';
  readonly label: string;
}> = [
  { section: 'headline', label: 'Headline' },
  { section: 'about', label: 'About' },
];

export function copyView(copy: LinkedIn.LinkedIn | null, state: ReturnType<typeof sourceState>) {
  const { bank, profile, removed } = state;
  const shown = copy?.bankVersion && !removed ? copy : undefined;
  const roles = new Map(Sources.linkedInRolesOf(bank).map(({ role }) => [role.id, role]));
  const entries = (shown?.entries ?? []).flatMap((entry) => {
    const role = roles.get(entry.roleId);
    return role ? [{ entry, role, ...Sources.linkedInEditSources(bank, profile, role.id) }] : [];
  });
  const skills = Technology.technologiesOf(bank.projects, bank.roles, bank.technologies)
    .slice(0, 30)
    .map(({ name }) => name);
  const { sources: summarySources } = Sources.linkedInEditSources(bank, profile);
  const groups = [
    { title: 'Experience', items: entries.filter(({ role }) => !RoleKind.isSideRole(role)) },
    { title: 'Projects', items: entries.filter(({ role }) => RoleKind.isSideRole(role)) },
  ];
  const blocks = [
    ...summaryFields.map(({ section }) => {
      const text = shown?.[section] ?? '';
      return Sources.linkedInTextProblem(section, text, summarySources) ? '' : text;
    }),
    ...groups.flatMap(({ title, items }) => {
      const copyable = items.flatMap(({ entry, role, sources }) => {
        const heading = [role.title, role.employer, datesOf(role)].filter(Boolean).join(', ');
        return entry.text && !Sources.linkedInTextProblem('entry', entry.text, sources)
          ? [[heading, entry.text].filter(Boolean).join('\n')]
          : [];
      });
      return copyable.join('') ? [[title, ...copyable].join('\n\n')] : [];
    }),
  ].filter(Boolean);
  return { shown, skills, summarySources, groups, blocks };
}

const model = Schema.Struct({
  hydrated: Schema.Boolean,
  copy: Schema.NullOr(copySchema),
  bank: Schema.NullOr(Workbench.bankRecordsSchema),
  drafts: Schema.Record(Schema.String, draftSchema),
  revision: Schema.Int,
  edited: Schema.Boolean,
  error: Schema.String,
  writeError: Schema.String,
  copyStatus: Schema.String,
});
export type Model = typeof model.Type;

export const definition = {
  name: 'LinkedInScreen',
  props: Schema.Struct({ pulseVersion: Schema.Int }),
  model,
  message: Message,
  queries: { profile: { query: ProfileQuery, args: () => ({}) } },
};

const component = Component.define(definition);

export const logic = {
  init: component.init(() => ({
    hydrated: false,
    copy: null,
    bank: null,
    drafts: {},
    revision: 0,
    edited: false,
    error: '',
    writeError: '',
    copyStatus: '',
  })),
  head: () => [Head.title('LinkedIn')],
  subscriptions: component.subscriptions(({ model: state }) => [
    Subscription.make(
      'linkedin-hydrated',
      Stream.map(Sync.isHydrated, (hydrated) => Message.Hydrated({ hydrated })),
    ),
    Subscription.make(
      'linkedin-copy',
      JobsClient.linkedin.pipe(Stream.map((copy) => Message.CopyChanged({ copy: copy ?? null }))),
    ),
    Subscription.make(
      'linkedin-bank',
      Workbench.studioBankRecords.pipe(Stream.map((bank) => Message.BankChanged({ bank }))),
    ),
    ...Object.entries(state.drafts).map(
      ([key, draft]) =>
        !draft.sent &&
        Subscription.make('linkedin-autosave', [key, draft.revision], () =>
          Stream.fromEffect(
            Effect.as(Effect.sleep('500 millis'), Message.Save({ key, revision: draft.revision })),
          ),
        ),
    ),
  ]),
  update: {
    Hydrated: ($: Update<typeof component>, { hydrated }: typeof Message.cases.Hydrated.Type) =>
      $.evolve({ hydrated }),

    CopyChanged: ($: Update<typeof component>, { copy }: typeof Message.cases.CopyChanged.Type) =>
      copy?.state === 'writing'
        ? $.evolve({ copy, drafts: {}, edited: false })
        : $.evolve({ copy }),

    BankChanged: ($: Update<typeof component>, { bank }: typeof Message.cases.BankChanged.Type) =>
      $.evolve({ bank }),

    Write: ($: Update<typeof component>) =>
      $.evolve({ writeError: '' }).run(ChangeLinkedIn.make({ intent: 'write' })),

    WriteFinished: (
      $: Update<typeof component>,
      { error }: typeof Message.cases.WriteFinished.Type,
    ) => $.evolve({ writeError: error }),

    Edited: (
      $: Update<typeof component>,
      { field, value, initial }: typeof Message.cases.Edited.Type,
    ) => {
      const revision = $.model.revision + 1;
      return $.evolve({
        revision,
        drafts: (drafts) => ({
          ...drafts,
          [fieldKey(field)]: { field, initial, value, revision, sent: false },
        }),
      });
    },

    Save: ($: Update<typeof component>, { key, revision }: typeof Message.cases.Save.Type) => {
      const pending = $.model.drafts[key];
      const { copy } = $.model;
      if (
        !pending ||
        pending.sent ||
        pending.revision !== revision ||
        !copy ||
        copy.state === 'writing'
      ) {
        return $;
      }
      const value = pending.value.trim();
      const profile = Option.getOrUndefined(AsyncResult.value($.queries.profile));
      const state = sourceState($.model.bank, profile, copy);
      const { section, roleId } = pending.field;
      const current =
        section === 'entry'
          ? copy.entries.find((entry) => entry.roleId === roleId)?.text
          : copy[section];
      const { sources } = Sources.linkedInEditSources(state.bank, state.profile, roleId);
      if (
        state.removed ||
        current !== pending.initial ||
        current === value ||
        Sources.linkedInTextProblem(section, value, sources)
      ) {
        return $;
      }
      return $.evolve({
        edited: true,
        error: '',
        drafts: (drafts) => ({ ...drafts, [key]: { ...pending, sent: true } }),
      }).run(
        ChangeLinkedIn.make({
          intent: 'edit',
          edit: { field: pending.field, text: value, revision },
        }),
      );
    },

    Saved: (
      $: Update<typeof component>,
      { key, revision, error }: typeof Message.cases.Saved.Type,
    ) =>
      $.evolve({
        error,
        drafts: (drafts) =>
          Object.fromEntries(
            Object.entries(drafts).filter(
              ([id, draft]) => id !== key || draft.revision !== revision,
            ),
          ),
      }),

    Copy: ($: Update<typeof component>, { text, name }: typeof Message.cases.Copy.Type) =>
      text ? $.run(CopyLinkedIn.make({ text, name })) : $,

    Copied: ($: Update<typeof component>, { status }: typeof Message.cases.Copied.Type) =>
      $.evolve({ copyStatus: status }),
  },
};
