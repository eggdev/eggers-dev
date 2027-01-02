import * as Screen from '@features/studio/model/resume-workbench-screen';
import type { Update } from '@repo/application/ui/update';
import type * as Resume from '@repo/jobs/contract/resume';
import * as JobsClient from '@repo/jobs/ui/client';
import { Stream } from 'effect';
import { Component, Subscription } from 'effect/ui';

const {
  definition,
  Message,
  Operation,
  ChangeResume,
  ExportResume,
  RewriteLine,
  emptyBank,
  readResume,
  studioBankRecords,
} = Screen;
type Model = Screen.Model;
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

// A sync acknowledgement only queues a content edit. Keep the draft until
// the server publishes its decision, and let a refusal be corrected in place.
function reconcile(draft: Model['draft'], resume: Resume.Resume | null): Model['draft'] {
  if (!draft?.submitted || draft.updatedAt === resume?.updatedAt) {
    return draft;
  }
  if (!resume) {
    return { ...draft, submitted: false };
  }
  if (!resume.lineEdit) {
    return null;
  }
  if (!resume.lineEdit.reason) {
    return draft;
  }
  return { ...draft, submitted: false, updatedAt: resume.updatedAt };
}

function rememberedPriority(model: Model, operation: typeof Operation.Type) {
  const { remembered } = model;
  if (!Operation.guards.Mark(operation) || operation.value !== 'omit') {
    return remembered;
  }
  const value = model.bank.roles.find((r) => r.id === operation.roleId)?.resumeRole;
  return value === 'omit' ? remembered : { ...remembered, [operation.roleId]: value ?? '' };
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
    draft: null,
    confirm: '',
    tools: false,
    bankRole: '',
    online: true,
    remembered: {},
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
  ]),
  update: {
    Loaded: ($: Update<typeof component>, { id, resume, job }: typeof Message.cases.Loaded.Type) =>
      id === $.props.resumeId
        ? $.evolve({
            read: { id, resume, job },
            draft: reconcile($.model.draft, resume),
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

    Online: ($: Update<typeof component>, { value }: typeof Message.cases.Online.Type) =>
      $.evolve({ online: value }),
    ToggleTools: ($: Update<typeof component>) => $.evolve({ tools: (open) => !open, confirm: '' }),
    ToggleBank: ($: Update<typeof component>, { roleId }: typeof Message.cases.ToggleBank.Type) =>
      $.evolve({ bankRole: (current) => (current === roleId ? '' : roleId) }),
    Confirm: ($: Update<typeof component>, { kind }: typeof Message.cases.Confirm.Type) =>
      $.evolve({ confirm: kind }),
    Opened: ($: Update<typeof component>, { index, text }: typeof Message.cases.Opened.Type) => {
      const resume = $.model.read?.resume;
      const line = resume?.lines[index];
      if (!resume || !line || $.model.draft) {
        return $;
      }
      return $.evolve({
        draft: {
          index,
          original: text ?? line.text,
          text: text ?? line.text,
          factIds: line.factIds,
          updatedAt: resume.updatedAt,
          submitted: false,
        },
        revision: (n) => n + 1,
        confirm: '',
        bankRole: '',
        actionError: '',
      });
    },
    // Navigation scopes the draft to this resume. The bank and resume can
    // arrive in either order, so let the view match it to a visible line.
    Restored: ($: Update<typeof component>, { draft }: typeof Message.cases.Restored.Type) =>
      !$.model.draft && !draft.submitted ? $.evolve({ draft, revision: (n) => n + 1 }) : $,
    Closed: ($: Update<typeof component>) =>
      $.evolve({ draft: null, confirm: '', revision: (n) => n + 1, actionError: '', bankRole: '' }),
    Edited: ($: Update<typeof component>, { text, factIds }: typeof Message.cases.Edited.Type) => {
      const { draft } = $.model;
      if (!draft || draft.submitted) {
        return $;
      }
      return $.evolve({
        draft: { ...draft, text, factIds: factIds ?? draft.factIds },
        revision: (n) => n + 1,
        confirm: '',
        actionError: '',
      });
    },
    Rewrite: ($: Update<typeof component>) => {
      const { draft, revision, online } = $.model;
      if (
        !draft ||
        !online ||
        draft.submitted ||
        $.model.readError ||
        !$.model.connected ||
        $.model.read?.resume?.updatedAt !== draft.updatedAt
      ) {
        return $;
      }
      return $.evolve({ confirm: '', actionError: '' }).run(
        RewriteLine.make({
          id: $.props.resumeId,
          index: draft.index,
          updatedAt: draft.updatedAt,
          revision,
        }),
      );
    },
    Rewritten: (
      $: Update<typeof component>,
      { text, error, revision }: typeof Message.cases.Rewritten.Type,
    ) => {
      const { draft } = $.model;
      if (
        !draft ||
        draft.submitted ||
        $.model.revision !== revision ||
        $.model.read?.resume?.updatedAt !== draft.updatedAt
      ) {
        return $;
      }
      return $.evolve({
        draft: { ...draft, text: error ? draft.text : text },
        actionError: error,
        revision: (n) => n + 1,
      });
    },
    Perform: ($: Update<typeof component>, { operation }: typeof Message.cases.Perform.Type) => {
      const { draft, read, revision, online } = $.model;
      const resume = read?.resume;
      if (
        $.model.readError ||
        !online ||
        draft?.submitted ||
        (resume?.lineEdit && !resume.lineEdit.reason)
      ) {
        return $;
      }
      const edit = Operation.guards.EditLine(operation) ? operation : null;
      if (edit && edit.expectedUpdatedAt !== resume?.updatedAt) {
        return $.evolve({
          actionError: 'This resume changed. Open the line again to use the latest version.',
        });
      }
      return $.evolve({
        actionError: '',
        confirm: '',
        remembered: rememberedPriority($.model, operation),
        draft: draft && edit ? { ...draft, submitted: true } : draft,
        ...(Operation.guards.Write(operation)
          ? { writingPhase: 'requesting' as const, tools: false }
          : {}),
      }).run(
        ChangeResume.make({ id: $.props.resumeId, operation, revision: edit ? revision : null }),
      );
    },
    Completed: (
      $: Update<typeof component>,
      { id, index, revision, error }: typeof Message.cases.Completed.Type,
    ) => {
      if (id !== $.props.resumeId) {
        return $;
      }
      const { draft } = $.model;
      const failed = draft && index === draft.index && revision === $.model.revision && error;
      return $.evolve({
        draft: failed ? { ...draft, submitted: false } : draft,
        actionError: error,
        refresh: (n) => n + 1,
        ...(index !== null && !error ? { facts: [], bankRole: '' } : {}),
        writingPhase: nextWritingPhaseOnComplete(error, index, $.model.writingPhase),
      });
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
