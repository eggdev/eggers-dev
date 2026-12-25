import * as StudioGate from '@features/studio/gate';
import * as Screen from '@features/studio/model/linkedin-screen';
import * as Workbench from '@features/studio/model/resume-workbench-screen';
import * as BankParts from '@features/studio/web/bank-parts';
import * as SlopSans from '@features/studio/web/slop-sans';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { field as dsField } from '@repo/design-system/ui/web/field';
import { heading } from '@repo/design-system/ui/web/heading';
import { input } from '@repo/design-system/ui/web/input';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import * as LinkedIn from '@repo/jobs/contract/linkedin';
import * as Sources from '@repo/jobs/contract/linkedin-sources';
import { Array, Option } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message, ChangeLinkedIn } = Screen;
type H = Html.H<Screen.Message>;

function copyButton(h: H, label: string, name: string, copyText: string, accessibleLabel?: string) {
  return button(h, {
    variant: 'outline',
    size: 'sm',
    disabled: !copyText,
    onPress: Message.Copy({ name, text: copyText }),
  })
    .attr('aria-label', accessibleLabel)
    .children(label);
}

function copyField(
  h: H,
  model: Screen.Model,
  options: {
    readonly field: Screen.Field;
    readonly label: string;
    readonly copyLabel: string;
    readonly value: string;
    readonly sources: ReadonlyArray<string>;
    readonly disabled: boolean;
  },
) {
  const { field, label, copyLabel, value, sources, disabled } = options;
  const { section } = field;
  const key = Screen.fieldKey(field);
  const draft = model.drafts[key];
  const current = draft?.initial === value ? draft : undefined;
  const shown = current?.value ?? value;
  const problem = shown.trim()
    ? Sources.linkedInTextProblem(section, shown.trim(), sources)
    : undefined;
  const id = `linkedin-${key}`;
  const changed = ({ value: next }: { readonly value: string }) =>
    Message.Edited({ field, value: next, initial: value });
  const blurred = () => current && Message.Save({ key, revision: current.revision });
  const fieldInput =
    section === 'headline'
      ? input(h, { disabled }).class('w-full').value(shown).on('input', changed).on('blur', blurred)
      : textarea(h, { disabled })
          .class('w-full')
          .value(shown)
          .on('input', changed)
          .on('blur', blurred);
  const count = `${shown.length.toLocaleString('en-US')} / ${LinkedIn.linkedinLimits[section].toLocaleString('en-US')}`;
  return h.div.class('grid justify-items-start gap-2').children(
    h.div
      .attr('data-outward-copy', 'true')
      .class('w-full')
      .children(
        dsField(h, {
          label,
          htmlFor: id,
          count,
          ...(problem ? { error: problem } : {}),
          children: fieldInput,
        }),
      ),
    copyButton(h, copyLabel, label, problem ? '' : shown.trim(), `Copy ${label}`),
  );
}

function sections(
  h: H,
  model: Screen.Model,
  data: ReturnType<typeof Screen.copyView>,
  disabled: boolean,
) {
  const { shown, groups, summarySources } = data;
  if (!shown) {
    return [];
  }
  return [
    ...Screen.summaryFields.map(({ section, label }) =>
      h.section.key(section).children(
        copyField(h, model, {
          field: { section },
          label,
          copyLabel: `Copy ${label.toLowerCase()}`,
          value: shown[section],
          sources: summarySources,
          disabled,
        }),
      ),
    ),
    ...groups
      .filter(({ items }) => Array.isReadonlyArrayNonEmpty(items))
      .map(({ title, items }) =>
        h.section
          .key(title)
          .class('grid gap-3 border-t border-line pt-5')
          .children(
            heading(h, 2).children(title),
            items.map(({ entry, role, sources }) => {
              const meta = [role.title && role.employer, Screen.datesOf(role)].filter(
                (part): part is string => Boolean(part),
              );
              return h.div
                .key(entry.roleId)
                .class('grid gap-3 border-b border-line py-4 last:border-b-0')
                .children(
                  h.div
                    .class('grid gap-1')
                    .children(
                      Typography.h3(h).children(role.title || role.employer),
                      Array.isReadonlyArrayNonEmpty(meta) &&
                        h.div
                          .class('flex flex-wrap gap-x-3 gap-y-1 text-caption text-fg-muted')
                          .children(meta.map((part) => h.span.key(part).children(part))),
                    ),
                  copyField(h, model, {
                    field: { section: 'entry', roleId: entry.roleId },
                    label: `Description for ${role.employer || role.title || 'this role'}`,
                    copyLabel: 'Copy description',
                    value: entry.text,
                    sources,
                    disabled,
                  }),
                );
            }),
          ),
      ),
  ];
}

function topSkills(h: H, skills: ReadonlyArray<string>) {
  return (
    Array.isReadonlyArrayNonEmpty(skills) &&
    h.section
      .class('grid justify-items-start gap-3 border-t border-line pt-5')
      .children(
        heading(h, 2).children('Top skills'),
        h.div
          .class('flex flex-wrap gap-2')
          .children(
            skills.map((skill) =>
              h.span
                .key(skill)
                .class('rounded-control bg-surface-raised px-2 py-0.5 text-caption text-fg')
                .children(skill),
            ),
          ),
        copyButton(h, 'Copy skills', 'Skills', skills.join('\n')),
      )
  );
}

function failure(copy: LinkedIn.LinkedIn | null) {
  const problem = copy?.problem;
  if (!problem) {
    return '';
  }
  return problem === 'unreadable'
    ? 'The studio could not use this draft. Write it again using your current sources.'
    : Workbench.fitProblemText[problem];
}

function linkedinSkeleton<M>(h: Html.H<M>) {
  return h.div
    .key('linkedin-skeleton')
    .attrs({ role: 'status', 'aria-label': 'Loading LinkedIn copy' })
    .class('grid gap-5 pb-8')
    .children(
      skeleton(h, { height: 14 }),
      skeleton(h, { height: 30 }),
      skeleton(h, { height: 30 }),
    );
}

export const LinkedInScreen = Html.component(Screen.definition)
  .make({
    ...Screen.logic,
    view: (h, model) => {
      const back = BankParts.backLink(h, StudioGate.studioPaths.profile, 'Profile');
      if (!model.hydrated || !model.bank) {
        return Workspace.collection(h, {
          title: 'LinkedIn',
          back,
          children: linkedinSkeleton(h),
        });
      }
      const profile = Option.getOrUndefined(AsyncResult.value(h.queries.profile));
      const source = Screen.sourceState(model.bank, profile, model.copy ?? undefined);
      const { skills, blocks, ...copy } = Screen.copyView(model.copy, source);
      const writing = model.copy?.state === 'writing';
      const pending = h.isRunning(ChangeLinkedIn, { intent: 'write' });
      const saving = h.isRunning(ChangeLinkedIn, { intent: 'edit' });
      const all = [
        ...blocks,
        ...(Array.isReadonlyArrayNonEmpty(skills) ? [`Top skills\n${skills.join('\n')}`] : []),
      ].join('\n\n');
      const saveStatus = saving ? 'Saving…' : 'All changes saved';
      const writeProblem = model.writeError || failure(model.copy);
      return Workspace.collection(h, {
        title: 'LinkedIn',
        back,
        action: h.div.class('flex flex-wrap gap-2').children(
          Array.isReadonlyArrayNonEmpty(blocks) && copyButton(h, 'Copy all', 'LinkedIn copy', all),
          button(h, {
            variant: 'primary',
            size: 'sm',
            disabled: pending || saving,
            onPress: Message.Write(),
          }).children(model.copy ? 'Write LinkedIn copy again' : 'Write LinkedIn copy'),
        ),
        children: h.div
          .key('linkedin-content')
          .class('grid w-full gap-5 pb-8')
          .children(
            h.div.class('grid gap-2').children(
              Typography.muted(h)
                .attrs({ role: 'status', 'aria-live': 'polite' })
                .children(
                  Screen.linkedInStatus(model.copy ?? undefined, source.removed, source.stale),
                ),
              writing &&
                Typography.muted(h).children(
                  'If nothing changes within five minutes, write it again.',
                ),
              h.div.attrs({ role: 'status', 'aria-live': 'polite' }).children(
                writeProblem &&
                  Alert.alert(h, {
                    variant: 'destructive',
                    size: 'sm',
                    description: writeProblem,
                  }),
              ),
              Typography.muted(h)
                .attrs({ role: 'status', 'aria-live': 'polite' })
                .children(model.copyStatus),
              Typography.muted(h)
                .attrs({ role: 'status', 'aria-live': 'polite' })
                .children(model.error ? `Not saved. ${model.error}` : model.edited && saveStatus),
              model.copy && SlopSans.SlopSansToggle(h, { props: {} }),
            ),
            sections(h, model, { ...copy, skills, blocks }, writing || pending),
            topSkills(h, skills),
          ),
      });
    },
  })
  .pipe(Component.provide(ChangeLinkedIn.layer));
