import * as Studio from '@features/studio/gate';
import * as Screen from '@features/studio/model/resume-workbench-screen';
import type { Fact, Role } from '@repo/bank/contract/bank';
import * as Tree from '@repo/bank/contract/tree';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { field } from '@repo/design-system/ui/web/field';
import { nativeSelect } from '@repo/design-system/ui/web/native-select';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Resume from '@repo/jobs/contract/resume';
import * as Claims from '@repo/jobs/contract/resume-claims';
import * as Document from '@repo/jobs/contract/resume-document';
import * as Return from '@repo/jobs/ui/resume-return';
import type { Html } from 'effect/ui/html';

const { Message, Operation, ChangeResume, RewriteLine } = Screen;
type H = Html.H<Screen.Message>;
type Draft = NonNullable<Screen.Model['draft']>;
type Entry = Document.ResumeEntry;
const close = Message.Closed();
const keep = Message.Confirm({ kind: '' });
const actions = 'flex flex-wrap items-center gap-x-4 gap-y-4';
const options = [
  { value: '', label: 'Automatic' },
  { value: 'primary', label: 'Primary role' },
  { value: 'concurrent', label: 'Parallel venture' },
  { value: 'early', label: 'Earlier career' },
  { value: 'omit', label: 'Omit from resume' },
];

export function locked(h: H, state: Screen.Model, resume: Resume.Resume) {
  return (
    Boolean(state.readError) ||
    !state.online ||
    resume.state === 'writing' ||
    Boolean(resume.lineEdit && !resume.lineEdit.reason) ||
    h.isRunning(ChangeResume) ||
    state.writingPhase !== 'idle' ||
    Boolean(state.draft?.submitted)
  );
}

function mark(roleId: string, value: string) {
  return Screen.isMark(value)
    ? Message.Perform({ operation: Operation.Mark({ roleId, value }) })
    : undefined;
}

function changed(draft: Draft, entry: Entry) {
  return (
    draft.text.trim() !== entry.line.text ||
    draft.factIds.join(',') !== entry.line.factIds.join(',')
  );
}

function factLink(base: string, from: string, id: string, fact: Fact) {
  const params = new URLSearchParams({ from, line: id, fact: fact.id });
  return `${base}?${params.toString()}#fact-${encodeURIComponent(fact.id)}`;
}

function evidence(
  h: H,
  entry: Entry,
  ids: ReadonlyArray<string>,
  facts: Map<string, Fact>,
  resume: Resume.Resume,
) {
  const general = resume.id === Resume.generalResumeId;
  const from = general ? Studio.studioPaths.generalResume : Studio.studioPaths.job(resume.id);
  return h.div
    .attrs({ role: 'group', 'aria-label': 'Facts behind this line' })
    .class('grid gap-3 rounded-surface border border-line p-3')
    .children(
      entry.line.part === 'Summary' &&
        h.a
          .attr(
            'href',
            `${Studio.studioPaths.profile}?${new URLSearchParams({
              from,
              line: 'summary-main',
            }).toString()}#profile-identity`,
          )
          .class('inline-flex min-h-11 items-center text-label underline underline-offset-4')
          .children('Profile headline, pitch and work style'),
      ids.map((id) => {
        const fact = facts.get(id);
        return (
          fact &&
          h.div
            .key(id)
            .class('grid justify-items-start gap-2')
            .children(
              Typography.muted(h).children(fact.text),
              button(h, {
                element: h.a.attr(
                  'href',
                  factLink(
                    Studio.studioPaths.project(fact.projectId),
                    from,
                    String(entry.index),
                    fact,
                  ),
                ),
                variant: 'ghost',
                size: 'sm',
              }).children('Open fact in bank'),
            )
        );
      }),
    );
}

function choices(
  h: H,
  state: Screen.Model,
  resume: Resume.Resume,
  role: Role,
  unused: ReadonlyArray<Fact>,
  entry?: Entry,
) {
  const replacing = Boolean(entry);
  const open = state.bankRole === role.id;
  const busy = locked(h, state, resume);
  const label = replacing ? 'Replace from bank' : 'Add bullet from bank';
  const { draft } = state;
  return (
    unused.length > 0 &&
    h.div.class('grid justify-items-start gap-3').children(
      button(h, {
        variant: 'outline',
        size: 'sm',
        disabled: busy || (!replacing && draft !== null),
        onPress: Message.ToggleBank({ roleId: role.id }),
      })
        .attr('aria-expanded', open ? 'true' : 'false')
        .children(`${label} (${unused.length})`),
      open &&
        h.div.class('grid gap-3 rounded-surface border border-line p-3').children(
          unused.map((fact) => {
            const insert = Message.Perform({
              operation: Operation.EditLine({
                text: fact.text,
                index: resume.lines.length,
                expectedUpdatedAt: resume.updatedAt,
                factIds: [fact.id],
              }),
            });
            return h.div
              .key(fact.id)
              .class('grid justify-items-start gap-2')
              .children(
                text(h).children(fact.text),
                button(h, {
                  variant: 'secondary',
                  size: 'sm',
                  disabled:
                    busy ||
                    fact.text.length > Resume.resumeLimits.line ||
                    (!replacing && !Resume.canAddBullet(resume.lines)),
                  onPress: entry ? Message.Edited({ text: fact.text, factIds: [fact.id] }) : insert,
                }).children(replacing ? 'Use in draft' : 'Insert bullet'),
              );
          }),
        ),
    )
  );
}

function confirmation(
  h: H,
  guard: Screen.Model['confirm'],
  disabled: boolean,
  remove: Screen.Message,
) {
  if (!guard || guard === 'regenerate') {
    return;
  }
  const prompts = {
    discard: { question: 'Discard this draft?', label: 'Discard draft', onPress: close },
    remove: {
      question: 'Remove this bullet and its draft? The bank fact stays.',
      label: 'Confirm removal',
      onPress: remove,
    },
    rewrite: {
      question: 'Replace this draft with a rewrite?',
      label: 'Replace draft',
      onPress: Message.Rewrite(),
    },
  };
  const choice = prompts[guard];
  return h.div.class(actions).children(
    text(h).children(choice.question),
    button(h, { variant: 'secondary', onPress: keep }).children('Keep my draft'),
    button(h, {
      variant: 'outline',
      disabled: guard !== 'discard' && disabled,
      onPress: choice.onPress,
    }).children(choice.label),
  );
}

function matches(draft: Draft, entry: Entry) {
  return draft.index === entry.index && draft.original === entry.line.text;
}

function closeEditor(h: H, draft: Draft, dirty: boolean) {
  return button(h, {
    variant: 'ghost',
    disabled: draft.submitted,
    onPress: dirty ? Message.Confirm({ kind: 'discard' }) : close,
  }).children('Close editor');
}

// Keep unsaved wording separate from the document if its source disappears.
// Never repeat the hidden original or offer edits against a replacement row.
export function unavailableDraft(h: H, state: Screen.Model, entries: ReadonlyArray<Entry>) {
  const { draft } = state;
  if (
    !draft ||
    (!state.read && !state.readError) ||
    entries.some((entry) => matches(draft, entry))
  ) {
    return;
  }
  const dirty = draft.text !== draft.original;
  return h.div
    .key('unavailable-draft')
    .class('grid min-w-0 justify-items-start gap-3')
    .children(
      Alert.alert(h, {
        description: dirty
          ? 'This line is unavailable. Copy your draft before closing it.'
          : 'This line is no longer available.',
      }),
      dirty && h.div.class('min-w-0 break-words').children(text(h).children(draft.text)),
      closeEditor(h, draft, dirty),
      state.confirm === 'discard' && confirmation(h, 'discard', false, close),
    );
}

export function inlineRows(
  h: H,
  state: Screen.Model,
  resume: Resume.Resume,
  sources: Document.ResumeSources,
) {
  const nodes = Tree.projectsIn(sources.tree);
  const facts = new Map(nodes.flatMap((n) => n.facts.map((f) => [f.id, f] as const)));
  const used = new Set(resume.lines.filter((l) => l.part !== 'Summary').flatMap((l) => l.factIds));
  const grounding = Document.groundingFrom(sources);
  const busy = locked(h, state, resume);
  const editing = state.draft;
  const unused = (role: Role) =>
    nodes
      .filter((n) => n.role?.id === role.id)
      .flatMap((n) => n.facts)
      .filter((f) => f.text.trim() && !used.has(f.id));
  function editor(
    entry: Entry,
    draft: Draft,
    previous: Entry | undefined,
    next: Entry | undefined,
    role?: Role,
  ) {
    const { index, line } = entry;
    const summary = line.part === 'Summary';
    const dirty = changed(draft, entry);
    const id = `resume-line-${index}`;
    const stale = !draft.submitted && draft.updatedAt !== resume.updatedAt;
    const problem = dirty
      ? Claims.claimProblem(
          draft.text,
          grounding.sourcesOf({ ...line, factIds: draft.factIds }) ?? [],
        )
      : undefined;
    const submit = (action?: 'up' | 'down' | 'remove', target?: Entry) =>
      Message.Perform({
        operation: Operation.EditLine({
          index,
          expectedUpdatedAt: draft.updatedAt,
          text: action ? line.text : draft.text.trim(),
          ...(action ? { action } : { factIds: draft.factIds }),
          ...(target ? { targetIndex: target.index } : {}),
        }),
      });
    const rewriting = h.isRunning(RewriteLine);
    const guard = state.confirm;
    const swapped = draft.factIds.join(',') !== line.factIds.join(',');
    const disabled = busy || stale || rewriting;
    const controls = () =>
      h.div.class(actions).children(
        button(h, {
          variant: 'primary',
          disabled: disabled || !dirty || !draft.text.trim() || Boolean(problem),
          onPress: submit(),
        }).children(summary ? 'Save summary' : 'Save bullet'),
        button(h, {
          variant: 'outline',
          disabled: disabled || !state.connected || swapped,
          loading: rewriting,
          onPress: dirty ? Message.Confirm({ kind: 'rewrite' }) : Message.Rewrite(),
        }).children('Rewrite into draft'),
        !summary &&
          button(h, {
            variant: 'ghost',
            disabled: disabled || dirty || !previous,
            onPress: submit('up', previous),
          }).children('Move up'),
        !summary &&
          button(h, {
            variant: 'ghost',
            disabled: disabled || dirty || !next,
            onPress: submit('down', next),
          }).children('Move down'),
        !summary &&
          button(h, {
            variant: 'ghost',
            disabled,
            onPress: Message.Confirm({ kind: 'remove' }),
          }).children('Remove from resume'),
        closeEditor(h, draft, dirty),
      );
    return h.div
      .key('editing')
      .attr('data-outward-copy', 'true')
      .class('grid w-full min-w-0 gap-4 rounded-surface border border-line-strong bg-surface p-3')
      .children(
        field(h, {
          label: summary ? 'Edit summary' : 'Edit bullet',
          htmlFor: id,
          ...(problem ? { error: problem } : {}),
          children: textarea(h)
            .attrs({ maxlength: String(Resume.resumeLimits.line) })
            .attr('id', id)
            .value(draft.text)
            .disabled(draft.submitted)
            .on('input', ({ value }) => Message.Edited({ text: value }))
            .onMount(Return.focus({ active: true })),
        }),
        Typography.muted(h).children(`${draft.text.length} / ${Resume.resumeLimits.line}`),
        dirty && Typography.muted(h).children(`Confirmed wording was ${line.text}`),
        stale &&
          Alert.alert(h, {
            description: 'This resume changed. Copy your draft before reopening this line.',
            variant: 'destructive',
          }),
        evidence(h, entry, draft.factIds, facts, resume),
        controls(),
        role && !dirty && choices(h, state, resume, role, unused(role), entry),
        confirmation(h, guard, disabled, submit('remove')),
      );
  }
  const lines = (entries: ReadonlyArray<Entry>, listLabel: string, role?: Role) =>
    h.div
      .attrs({ role: 'list', 'aria-label': listLabel })
      .class('grid gap-3')
      .children(
        entries.map((entry, i) => {
          const { index, line } = entry;
          const open = state.facts.includes(index);
          const draft = editing && matches(editing, entry) ? editing : null;
          return h.div
            .key(String(index))
            .attr('role', 'listitem')
            .class('grid min-w-0 gap-3 border-b border-line py-3 last:border-b-0')
            .children(
              draft
                ? editor(entry, draft, entries[i - 1], entries[i + 1], role)
                : [
                    text(h).attr('data-outward-copy', 'true').children(line.text),
                    h.div.class('flex flex-wrap items-center justify-between gap-4').children(
                      button(h, {
                        variant: 'ghost',
                        size: 'sm',
                        onPress: Message.ToggledFacts({ index }),
                      })
                        .attr('aria-expanded', open ? 'true' : 'false')
                        .children(open ? 'Hide facts behind this line' : 'Facts behind this line'),
                      button(h, {
                        variant: 'outline',
                        size: 'sm',
                        disabled: editing !== null || busy,
                        onPress: Message.Opened({ index, text: line.text }),
                      }).children(line.part === 'Summary' ? 'Edit summary' : 'Edit bullet'),
                    ),
                    open && evidence(h, entry, line.factIds, facts, resume),
                  ],
              line.refused &&
                Typography.muted(h).children(
                  `Check refused “${line.refused.text}” — ${line.refused.reason}`,
                ),
            );
        }),
      );
  const priority = (role: Role) =>
    nativeSelect(h, {
      value: role.resumeRole ?? '',
      attrs: { 'aria-label': `Tie-break priority for ${role.employer}` },
      disabled: busy || editing !== null,
      onChange: (value) => mark(role.id, value),
      children: options,
    });
  const restore = sources.tree.roles
    .filter(({ role }) => role.resumeRole === 'omit')
    .map(({ role }) =>
      button(h, {
        variant: 'ghost',
        disabled: busy || editing !== null,
        onPress: mark(role.id, state.remembered[role.id] ?? ''),
      })
        .key(role.id)
        .children(`Restore ${role.employer || role.title}`),
    );
  return {
    lines,
    priority,
    restore,
    add: (role: Role) => !editing && choices(h, state, resume, role, unused(role)),
  };
}
