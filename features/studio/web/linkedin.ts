import * as StudioGate from '@features/studio/gate';
import * as Screen from '@features/studio/model/linkedin-screen';
import * as Workbench from '@features/studio/model/resume-workbench-screen';
import { button } from '@repo/design-system/ui/web/button';
import { heading } from '@repo/design-system/ui/web/heading';
import { input } from '@repo/design-system/ui/web/input';
import { label as fieldLabel } from '@repo/design-system/ui/web/label';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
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
    readonly value: string;
    readonly sources: ReadonlyArray<string>;
    readonly disabled: boolean;
  },
) {
  const { field, label, value, sources, disabled } = options;
  const { section } = field;
  const key = Screen.fieldKey(field);
  const draft = model.drafts[key];
  const current = draft?.initial === value ? draft : undefined;
  const shown = current?.value ?? value;
  const problem = shown.trim() && Sources.linkedInTextProblem(section, shown.trim(), sources);
  const id = `linkedin-${key}`;
  const describedBy = problem ? `${id}-problem` : `${id}-count`;
  const changed = ({ value: next }: { readonly value: string }) =>
    Message.Edited({ field, value: next, initial: value });
  const blurred = () => current && Message.Save({ key, revision: current.revision });
  const fieldInput =
    section === 'headline'
      ? input(h, { disabled })
          .id(id)
          .class('w-full')
          .attrs({ 'aria-describedby': describedBy, 'aria-invalid': problem ? 'true' : undefined })
          .value(shown)
          .on('input', changed)
          .on('blur', blurred)
      : textarea(h, { disabled })
          .id(id)
          .class('w-full')
          .attrs({ 'aria-describedby': describedBy, 'aria-invalid': problem ? 'true' : undefined })
          .value(shown)
          .on('input', changed)
          .on('blur', blurred);
  return h.div.class('grid justify-items-start gap-2').children(
    fieldLabel(h, { htmlFor: id }).children(label),
    fieldInput,
    problem && h.div.id(`${id}-problem`).class('text-caption text-error-fg').children(problem),
    Typography.muted(h)
      .id(`${id}-count`)
      .class('tabular-nums')
      .children(
        `${shown.length.toLocaleString('en-US')} / ${LinkedIn.linkedinLimits[section].toLocaleString('en-US')}`,
      ),
    copyButton(h, 'Copy', label, problem ? '' : shown.trim(), `Copy ${label}`),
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
          .class('grid gap-3')
          .children(
            heading(h, 2).children(title),
            items.map(({ entry, role, sources }) =>
              h.div
                .key(entry.roleId)
                .class('grid gap-3 rounded-control border border-line p-4')
                .children(
                  h.div.children(
                    Typography.h3(h).children(role.title || role.employer),
                    Typography.muted(h).children(
                      [role.title && role.employer, Screen.datesOf(role)]
                        .filter(Boolean)
                        .join(' · '),
                    ),
                  ),
                  copyField(h, model, {
                    field: { section: 'entry', roleId: entry.roleId },
                    label: `Description for ${role.employer || role.title || 'this role'}`,
                    value: entry.text,
                    sources,
                    disabled,
                  }),
                ),
            ),
          ),
      ),
  ];
}

function topSkills(h: H, skills: ReadonlyArray<string>) {
  return h.section
    .class('grid justify-items-start gap-2')
    .children(
      heading(h, 2).children('Top skills'),
      Array.isReadonlyArrayNonEmpty(skills)
        ? [
            text(h).children(skills.join(' · ')),
            copyButton(h, 'Copy skills', 'Skills', skills.join('\n')),
          ]
        : Typography.muted(h).children(
            'Confirm technologies in your public bank to list them here.',
          ),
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

export const LinkedInScreen = Html.component(Screen.definition)
  .make({
    ...Screen.logic,
    view: (h, model) => {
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
      return h.main.class('workspace-collection').children(
        h.header.class('workspace-header').children(heading(h, 1).children('LinkedIn')),
        h.div.class('grid w-full max-w-xl gap-5 pb-8').children(
          h.a
            .attr('href', StudioGate.studioPaths.profile)
            .class('justify-self-start text-label underline')
            .children('Profile'),
          h.div.class('grid gap-2').children(
            Typography.muted(h)
              .attrs({ role: 'status', 'aria-live': 'polite' })
              .children(
                Screen.linkedInStatus(model.copy ?? undefined, source.removed, source.stale),
              ),
            h.div.class('flex flex-wrap gap-2').children(
              button(h, {
                variant: 'primary',
                size: 'sm',
                disabled: pending || saving,
                onPress: Message.Write(),
              }).children(model.copy ? 'Write LinkedIn copy again' : 'Write LinkedIn copy'),
              Array.isReadonlyArrayNonEmpty(blocks) &&
                copyButton(h, 'Copy all', 'LinkedIn copy', all),
            ),
            writing &&
              Typography.muted(h).children(
                'If nothing changes within five minutes, write it again.',
              ),
            h.div
              .attr('role', 'alert')
              .class('text-caption text-error-fg')
              .children(model.writeError || failure(model.copy)),
            Typography.muted(h)
              .attrs({ role: 'status', 'aria-live': 'polite' })
              .children(model.copyStatus),
            Typography.muted(h)
              .attrs({ role: 'status', 'aria-live': 'polite' })
              .children(model.error ? `Not saved. ${model.error}` : model.edited && saveStatus),
          ),
          sections(h, model, { ...copy, skills, blocks }, writing || pending),
          topSkills(h, skills),
        ),
      );
    },
  })
  .pipe(Component.provide(ChangeLinkedIn.layer));
