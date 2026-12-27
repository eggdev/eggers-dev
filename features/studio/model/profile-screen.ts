import * as LinkedInScreen from '@features/studio/model/linkedin-screen';
import * as Workbench from '@features/studio/model/resume-workbench-screen';
import type { Update } from '@repo/application/ui/update';
import * as LinkedIn from '@repo/jobs/contract/linkedin';
import * as Resume from '@repo/jobs/contract/resume';
import * as Publication from '@repo/jobs/contract/resume-publication';
import * as JobsClient from '@repo/jobs/ui/client';
import * as JobsHttp from '@repo/jobs/ui/http';
import * as Checks from '@repo/profile/contract/checks';
import * as Profile from '@repo/profile/contract/profile';
import { EditProfile } from '@repo/profile/ui/edit-profile';
import { ProfileQuery } from '@repo/profile/ui/profile-query';
import * as Client from '@repo/sync/ui/client';
import { Array, Effect, Option, Schema, Stream } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import { Command, Component, Head, Subscription, UiSchema } from 'effect/ui';

const fieldSchema = Schema.Literals([
  'name',
  'headline',
  'pitch',
  'howIWork',
  'voice',
  'email',
  'phone',
  'place',
  'searchTitle',
  'searchDescription',
  'previewImage',
]);
export type Field = typeof fieldSchema.Type;
const linkFields = Schema.Struct({ label: Schema.String, url: Schema.String });
const rowSchema = Schema.Struct({
  ...linkFields.fields,
  id: Schema.String,
  checked: Schema.Boolean,
});
const textDraft = Schema.Struct({
  value: Schema.String,
  revision: Schema.Int,
  sent: Schema.Boolean,
});
const linkDraft = Schema.Struct({
  rows: Schema.Array(rowSchema),
  revision: Schema.Int,
  dirty: Schema.Boolean,
});
const sourceSchema = Schema.Literals([...fieldSchema.literals, 'links', 'showInSearch']);
const transaction = Schema.Struct({
  source: sourceSchema,
  revision: Schema.Int,
  id: Schema.String,
});

export const Message = UiSchema.TaggedEnum({
  Hydrated: { hydrated: Schema.Boolean },
  ChangedText: { field: fieldSchema, value: Schema.String },
  BlurredText: { field: fieldSchema },
  SaveText: { field: fieldSchema, revision: Schema.Int },
  AddedLink: {},
  ChangedLink: { id: Schema.String, part: Schema.Literals(['label', 'url']), value: Schema.String },
  RemovedLink: { id: Schema.String },
  BlurredLink: { id: Schema.String },
  SaveLinks: { revision: Schema.Int },
  ChangedSearchVisibility: { value: Schema.Boolean },
  Sent: transaction.fields,
  Synced: { ...transaction.fields, error: Schema.String },
  GeneralResumeFailed: {},
  GeneralResumeChanged: { resume: Schema.NullOr(Schema.declare(Resume.resumeRecord.is)) },
  LinkedInChanged: { copy: Schema.NullOr(Schema.declare(LinkedIn.linkedinRecord.is)) },
  BankChanged: { bank: Workbench.bankRecordsSchema },
});
export type Message = typeof Message.Type;

const modelSchema = Schema.Struct({
  hydrated: Schema.Boolean,
  resumeLoaded: Schema.Boolean,
  resumeFailed: Schema.Boolean,
  edited: Schema.Boolean,
  drafts: Schema.Record(fieldSchema, Schema.optionalKey(textDraft)),
  checked: Schema.Array(fieldSchema),
  linkDraft: Schema.NullOr(linkDraft),
  revision: Schema.Int,
  transactions: Schema.Array(transaction),
  error: Schema.String,
  searchVisibility: Schema.NullOr(Schema.Boolean),
  resume: Schema.NullOr(Schema.declare(Resume.resumeRecord.is)),
  linkedin: Schema.NullOr(Schema.declare(LinkedIn.linkedinRecord.is)),
  bank: Schema.NullOr(Workbench.bankRecordsSchema),
});
export type Model = typeof modelSchema.Type;

const blankProfile = Profile.emptyProfile('');

export function currentProfile(
  result: AsyncResult.AsyncResult<Profile.Profile | undefined, never>,
) {
  return Option.getOrUndefined(AsyncResult.value(result)) ?? blankProfile;
}

export function shownText(profile: Profile.Profile, model: Model, field: Field) {
  return model.drafts[field]?.value ?? profile[field] ?? '';
}

export function liveLinks(profile: Profile.Profile, draft: Model['linkDraft']) {
  return (
    draft?.rows ??
    profile.links.map((link, index) => ({
      ...link,
      id: `existing-${index}`,
      checked: false,
    }))
  );
}

function filled({ label, url }: Profile.ProfileLink) {
  return Boolean(label.trim() || url.trim());
}

export function storedLinks(rows: ReadonlyArray<Profile.ProfileLink>) {
  if (rows.some((link) => Checks.linkProblem(link))) {
    return null;
  }
  return rows.filter(filled).map((link) => ({
    label: link.label.trim(),
    url: Checks.webAddress(link.url) ?? link.url.trim(),
  }));
}

type Edit = Parameters<typeof EditProfile.make>[0];
type Source = typeof sourceSchema.Type;

function save(edit: Edit, source: Source, revision: number) {
  return EditProfile.make(edit).pipe(Command.map((id) => Message.Sent({ id, source, revision })));
}

export const definition = {
  name: 'ProfileScreen',
  props: Schema.Struct({ pulseVersion: Schema.Int }),
  model: modelSchema,
  message: Message,
  queries: { profile: { query: ProfileQuery, args: () => ({}) } },
};

const component = Component.define(definition);

function normalized(field: Field, text: string) {
  const value = text.trim();
  return field === 'previewImage' ? (Checks.previewImageAddress(value) ?? value) : value;
}

function saveText(
  $: Update<typeof component>,
  { field, revision }: typeof Message.cases.SaveText.Type,
) {
  const draft = $.model.drafts[field];
  if (
    !draft ||
    draft.sent ||
    draft.revision !== revision ||
    Checks.fieldProblem(field, draft.value)
  ) {
    return $;
  }
  const value = normalized(field, draft.value);
  const profile = currentProfile($.queries.profile);
  const submitted = $.evolve({
    drafts: (drafts) => ({ ...drafts, [field]: { ...draft, sent: true } }),
  });
  return value === (profile[field] ?? '')
    ? submitted
    : submitted.run(save({ [field]: value }, field, revision));
}

function saveLinks($: Update<typeof component>, { revision }: typeof Message.cases.SaveLinks.Type) {
  const draft = $.model.linkDraft;
  if (!draft?.dirty || draft.revision !== revision) {
    return $;
  }
  const links = storedLinks(draft.rows);
  if (!links) {
    return $;
  }
  const profile = currentProfile($.queries.profile);
  const submitted = $.evolve({ linkDraft: { ...draft, dirty: false } });

  return JSON.stringify(links) === JSON.stringify(profile.links)
    ? submitted
    : submitted.run(save({ links }, 'links', revision));
}

export const logic = {
  init: component.init(() => ({
    hydrated: false,
    resumeLoaded: false,
    resumeFailed: false,
    edited: false,
    drafts: {},
    checked: [],
    linkDraft: null,
    revision: 0,
    transactions: [],
    error: '',
    searchVisibility: null,
    resume: null,
    linkedin: null,
    bank: null,
  })),
  head: () => [Head.title('Profile')],
  subscriptions: component.subscriptions(({ props, model: state }) => [
    Subscription.make(
      'profile-hydrated',
      Stream.map(Client.isHydrated, (hydrated) => Message.Hydrated({ hydrated })),
    ),
    Subscription.make('profile-general-resume', props.pulseVersion, () =>
      Stream.fromEffect(
        JobsHttp.queryGeneralResume.pipe(
          Effect.match({
            onSuccess: ({ resume }) => Message.GeneralResumeChanged({ resume }),
            onFailure: () => Message.GeneralResumeFailed(),
          }),
        ),
      ),
    ),
    Subscription.make(
      'profile-linkedin',
      JobsClient.linkedin.pipe(
        Stream.map((copy) => Message.LinkedInChanged({ copy: copy ?? null })),
      ),
    ),
    Subscription.make(
      'profile-bank',
      Workbench.studioBankRecords.pipe(Stream.map((bank) => Message.BankChanged({ bank }))),
    ),
    ...fieldSchema.literals.map((field) => {
      const pending = state.drafts[field];
      return (
        pending &&
        !pending.sent &&
        Subscription.make('profile-text-save', [field, pending.revision], () =>
          Stream.fromEffect(
            Effect.as(
              Effect.sleep('500 millis'),
              Message.SaveText({ field, revision: pending.revision }),
            ),
          ),
        )
      );
    }),
    state.linkDraft?.dirty &&
      Subscription.make('profile-links-save', state.linkDraft.revision, (revision) =>
        Stream.fromEffect(Effect.as(Effect.sleep('500 millis'), Message.SaveLinks({ revision }))),
      ),
    ...state.transactions.map((tx) =>
      Subscription.make('profile-sync', tx.id, () =>
        Stream.fromEffect(
          Workbench.syncResult(tx.id).pipe(Effect.map((error) => Message.Synced({ ...tx, error }))),
        ),
      ),
    ),
  ]),
  update: {
    Hydrated: ($: Update<typeof component>, { hydrated }: typeof Message.cases.Hydrated.Type) =>
      $.evolve({ hydrated }),

    ChangedText: (
      $: Update<typeof component>,
      { field, value }: typeof Message.cases.ChangedText.Type,
    ) => {
      const revision = $.model.revision + 1;
      return $.evolve({
        edited: true,
        revision,
        drafts: (drafts) => ({ ...drafts, [field]: { value, revision, sent: false } }),
      });
    },

    BlurredText: (
      $: Update<typeof component>,
      { field }: typeof Message.cases.BlurredText.Type,
    ) => {
      const pending = $.model.drafts[field];
      const checked = $.model.checked.includes(field)
        ? $.model.checked
        : [...$.model.checked, field];
      return pending
        ? $.combine(
            (step) => step.evolve({ checked }),
            (step) => saveText(step, Message.SaveText({ field, revision: pending.revision })),
          )
        : $.evolve({ checked });
    },

    SaveText: saveText,

    AddedLink: ($: Update<typeof component>) => {
      const existing = liveLinks(currentProfile($.queries.profile), $.model.linkDraft);
      if (existing.length >= Profile.profileLimits.links) {
        return $;
      }
      const revision = $.model.revision + 1;
      return $.evolve({
        edited: true,
        revision,
        linkDraft: {
          rows: [...existing, { id: `new-${revision}`, label: '', url: '', checked: false }],
          dirty: $.model.linkDraft?.dirty ?? false,
          revision,
        },
      });
    },

    ChangedLink: (
      $: Update<typeof component>,
      { id, part, value }: typeof Message.cases.ChangedLink.Type,
    ) => {
      const rows = liveLinks(currentProfile($.queries.profile), $.model.linkDraft);
      const revision = $.model.revision + 1;
      return $.evolve({
        edited: true,
        revision,
        linkDraft: {
          rows: rows.map((row) => (row.id === id ? { ...row, [part]: value } : row)),
          dirty: true,
          revision,
        },
      });
    },

    RemovedLink: ($: Update<typeof component>, { id }: typeof Message.cases.RemovedLink.Type) => {
      const profile = currentProfile($.queries.profile);
      const rows = liveLinks(profile, $.model.linkDraft).filter((row) => row.id !== id);
      const revision = $.model.revision + 1;
      const links = storedLinks(rows);
      const edited = $.evolve({
        edited: true,
        revision,
        linkDraft: { rows, dirty: false, revision },
      });
      return links && JSON.stringify(links) !== JSON.stringify(profile.links)
        ? edited.run(save({ links }, 'links', revision))
        : edited;
    },

    BlurredLink: ($: Update<typeof component>, { id }: typeof Message.cases.BlurredLink.Type) => {
      const current = $.model.linkDraft;
      if (!current) {
        return $;
      }
      const rows = current.rows.map((row) => (row.id === id ? { ...row, checked: true } : row));
      return $.combine(
        (step) => step.evolve({ linkDraft: { ...current, rows } }),
        (step) => saveLinks(step, Message.SaveLinks({ revision: current.revision })),
      );
    },

    SaveLinks: saveLinks,

    ChangedSearchVisibility: (
      $: Update<typeof component>,
      { value }: typeof Message.cases.ChangedSearchVisibility.Type,
    ) => {
      const revision = $.model.revision + 1;
      return $.evolve({ edited: true, revision, searchVisibility: value, error: '' }).run(
        save({ showInSearch: value }, 'showInSearch', revision),
      );
    },

    Sent: ($: Update<typeof component>, tx: typeof Message.cases.Sent.Type) =>
      $.evolve({ transactions: (transactions) => [...transactions, tx] }),

    Synced: (
      $: Update<typeof component>,
      { id, source, revision, error }: typeof Message.cases.Synced.Type,
    ) => {
      const transactions = $.model.transactions.filter((tx) => tx.id !== id);
      if (source === 'links') {
        const links = $.model.linkDraft;
        const finished = links?.revision === revision && links.rows.every(filled);
        return $.evolve({ transactions, error, linkDraft: !error && finished ? null : links });
      }
      if (source === 'showInSearch') {
        const newer = transactions.some((tx) => tx.source === source && tx.revision > revision);
        return $.evolve({
          transactions,
          error,
          searchVisibility: newer ? $.model.searchVisibility : null,
        });
      }
      const pending = $.model.drafts[source];
      const drafts =
        pending?.revision === revision
          ? Object.fromEntries(Object.entries($.model.drafts).filter(([key]) => key !== source))
          : $.model.drafts;
      return $.evolve({ transactions, drafts, error });
    },

    GeneralResumeFailed: ($: Update<typeof component>) =>
      $.evolve({ resumeLoaded: true, resumeFailed: true }),
    GeneralResumeChanged: (
      $: Update<typeof component>,
      { resume }: typeof Message.cases.GeneralResumeChanged.Type,
    ) => $.evolve({ resume, resumeLoaded: true, resumeFailed: false }),

    LinkedInChanged: (
      $: Update<typeof component>,
      { copy }: typeof Message.cases.LinkedInChanged.Type,
    ) => $.evolve({ linkedin: copy }),

    BankChanged: ($: Update<typeof component>, { bank }: typeof Message.cases.BankChanged.Type) =>
      $.evolve({ bank }),
  },
};

export function profileSaveStatus(model: Model, stored: boolean, running: boolean) {
  if (model.error) {
    return `Not saved. ${model.error}`;
  }
  const drafts = Object.entries(model.drafts).filter(
    ([key, draft]) => Schema.is(fieldSchema)(key) && draft,
  );
  const dirty = drafts.some(
    ([key, draft]) =>
      Schema.is(fieldSchema)(key) && draft && !draft.sent && !Checks.fieldProblem(key, draft.value),
  );
  const invalidDraft = drafts.some(
    ([key, draft]) => Schema.is(fieldSchema)(key) && draft && Checks.fieldProblem(key, draft.value),
  );
  const invalidLinks = Boolean(model.linkDraft && !storedLinks(model.linkDraft.rows));
  if (
    dirty ||
    (model.linkDraft?.dirty && storedLinks(model.linkDraft.rows)) ||
    running ||
    Array.isReadonlyArrayNonEmpty(model.transactions)
  ) {
    return 'Saving…';
  }
  if (invalidDraft || invalidLinks) {
    return '';
  }
  return model.edited && stored ? 'All changes saved' : '';
}

export function summaryStatuses(model: Model, profile: Profile.Profile) {
  const sources = model.bank && Publication.publicResumeSourcesOf(model.bank, profile);
  const linkedIn = LinkedInScreen.sourceState(model.bank, profile, model.linkedin ?? undefined);
  let generalResume = '';
  if (model.resumeFailed) {
    generalResume = 'Could not read the general resume.';
  } else if (model.resumeLoaded && sources) {
    generalResume = Workbench.generalResumeStatus(model.resume ?? undefined, sources);
  }
  return {
    generalResume,
    linkedin: model.bank
      ? LinkedInScreen.linkedInStatus(model.linkedin ?? undefined, linkedIn.removed, linkedIn.stale)
      : '',
  };
}
