import * as Studio from '@features/studio/gate';
import * as SharedCommand from '@features/studio/model/bank-screen';
import * as ScreenModel from '@features/studio/model/role-screen';
import * as Shared from '@features/studio/web/bank-parts';
import type * as Bank from '@repo/bank/contract/bank';
import * as Checks from '@repo/bank/contract/checks';
import * as Coach from '@repo/bank/contract/coach';
import * as Limits from '@repo/bank/contract/limits';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Rollup from '@repo/bank/contract/technology-rollup';
import type * as Tree from '@repo/bank/contract/tree';
import { badge } from '@repo/design-system/ui/web/badge';
import { button } from '@repo/design-system/ui/web/button';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { label as uiLabel } from '@repo/design-system/ui/web/label';
import { nativeSelect } from '@repo/design-system/ui/web/native-select';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { switchControl } from '@repo/design-system/ui/web/switch';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import { Array } from 'effect';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

type Msg = typeof ScreenModel.Message.Type;
type Model = typeof ScreenModel.definition.model.Type;
type RoleText = typeof ScreenModel.Message.cases.Edited.Type.field;

const resumeOptions = [
  { value: '', label: 'Automatic' },
  { value: 'primary', label: 'Primary (4–5 bullets)' },
  { value: 'concurrent', label: 'Concurrent (3–4 bullets)' },
  { value: 'early', label: 'Earlier (1 bullet)' },
  { value: 'omit', label: 'Leave off resumes' },
];

function roleFields(h: Html.H<Msg>, role: Bank.Role, model: Model) {
  const side = RoleKind.isSideRole(role);
  const current = role.end === '' && !model.showEnd;
  const website = Checks.roleWebsiteOf(role.website ?? '', RoleKind.roleKindOf(role));
  const textField = (key: RoleText, textLabel: string, max: number, hint?: string) => {
    const id = `role-${key}`;
    const commit = (value: string) => ScreenModel.Message.Edited({ field: key, value });
    return Shared.bankField(
      h,
      {
        id,
        label: textLabel,
        max,
        value: role[key] ?? '',
        track: role.id,
        ...(hint ? { hint } : {}),
        ...(model.fieldErrors[key] ? { error: model.fieldErrors[key] } : {}),
      },
      commit,
      commit,
      (dirty) => ScreenModel.Message.FieldDirty({ id, dirty }),
    );
  };
  const month = (key: 'start' | 'end', textLabel: string) =>
    Shared.bankMonth(
      h,
      {
        id: `role-${key}`,
        label: textLabel,
        value: role[key],
        track: role.id,
        ...(model.fieldErrors[key] ? { error: model.fieldErrors[key] } : {}),
      },
      (value) => ScreenModel.Message.Edited({ field: key, value }),
    );
  return h.div.class('flex flex-col gap-4').children(
    switchControl(h, {
      key: 'side',
      label: 'Side project',
      checked: side,
      onCheckedChange: (value) => ScreenModel.Message.ChangedKind({ side: value }),
    }),
    h.div
      .class('@container')
      .children(
        h.div
          .class('grid grid-cols-1 gap-4 @md:grid-cols-2')
          .children(
            h.div
              .class('min-w-0')
              .children(
                textField('employer', side ? 'Name' : 'Employer', Limits.bankLimits.employer),
              ),
            h.div
              .class('min-w-0')
              .children(
                h.div
                  .class('flex flex-col gap-1')
                  .children(
                    textField(
                      'website',
                      'Website',
                      Limits.bankLimits.website,
                      side
                        ? 'Public link, such as an app store page or project site.'
                        : 'Employer website, such as example.com.',
                    ),
                    website &&
                      h.a
                        .attrs({ href: website, target: '_blank', rel: 'noopener noreferrer' })
                        .class('self-start text-caption text-fg-muted underline underline-offset-4')
                        .children(Checks.websiteLabel(website)),
                  ),
              ),
          ),
      ),
    h.div
      .class('@container')
      .children(
        h.div
          .class('grid grid-cols-1 gap-4 @md:grid-cols-2')
          .children(
            h.div
              .class('min-w-0')
              .children(textField('title', side ? 'Your part' : 'Title', Limits.bankLimits.title)),
            !side &&
              h.div
                .class('min-w-0')
                .children(textField('standardTitle', 'Standard title', Limits.bankLimits.title)),
            !side &&
              h.div
                .class('min-w-0')
                .children(textField('legalName', 'Legal name', Limits.bankLimits.employer)),
          ),
      ),
    !side &&
      h.div.class('@container').children(
        h.div.class('grid grid-cols-1 gap-4 @md:grid-cols-2').children(
          h.div
            .class('min-w-0')
            .children(textField('location', 'Location', Limits.bankLimits.location)),
          h.div.class('flex min-w-0 flex-col gap-1.5 text-label').children(
            uiLabel(h, { htmlFor: 'role-resume' }).children('On resumes'),
            nativeSelect(h, {
              value: role.resumeRole ?? '',
              attrs: { id: 'role-resume', 'aria-label': 'On resumes' },
              onChange: (value) => ScreenModel.Message.ChangedResume({ value }),
              children: resumeOptions,
            }),
          ),
        ),
      ),
    h.div.class('flex flex-wrap items-end gap-4').children(
      month('start', 'Start'),
      switchControl(h, {
        key: 'current',
        label: side ? 'I still work on it' : 'I work here now',
        checked: current,
        onCheckedChange: (value) => ScreenModel.Message.ChangedCurrent({ current: value }),
      }),
      !current && month('end', 'End'),
    ),
    Shared.privacySwitch(h, {
      id: role.id,
      checked: role.private,
      pending: h.isRunning(SharedCommand.BankPrivacy, { id: role.id }),
      hint: `Keeps this ${side ? 'side project' : 'role'}, its projects, and their facts off your public page.`,
      toggle: (value) => ScreenModel.Message.ChangedPrivacy({ value }),
    }),
  );
}

function projectsSection(h: Html.H<Msg>, { role, projects }: Tree.RoleNode) {
  return Shared.bankSection(
    h,
    'Projects',
    Array.isReadonlyArrayNonEmpty(projects)
      ? h.div.attrs({ role: 'list' }).children(
          projects.map(({ project, facts }) =>
            h.div
              .attrs({ role: 'listitem' })
              .key(project.id)
              .children(
                Workspace.row(h, {
                  title: project.name.trim() || 'Untitled project',
                  href: Studio.studioPaths.project(project.id),
                  ...(project.private ? { meta: badge(h).children('Private') } : {}),
                  updated: SharedCommand.countLabel(facts.length, 'fact'),
                }),
              ),
          ),
        )
      : Typography.muted(h).children('No projects yet.'),
    h.div.class('flex gap-2').children(
      Shared.bankLink(h, Studio.studioPaths.importToRole(role.id), 'Import career data'),
      button(h, {
        variant: 'secondary',
        size: 'sm',
        label: 'Add a project',
        disabled: h.isRunning(SharedCommand.AddBankRecord),
        onPress: ScreenModel.Message.ClickedAdd(),
      }),
    ),
  );
}

function roleSkeleton<M>(h: Html.H<M>) {
  return h.div
    .key('role-skeleton')
    .attrs({ role: 'status', 'aria-label': 'Loading role' })
    .class('@container flex flex-col gap-5')
    .children(
      h.div
        .class('grid grid-cols-1 gap-4 @md:grid-cols-2')
        .children(
          h.div.class('min-w-0').children(skeleton(h, { height: 14 })),
          h.div.class('min-w-0').children(skeleton(h, { height: 14 })),
        ),
      h.div
        .class('grid grid-cols-1 gap-4 @md:grid-cols-2')
        .children(
          h.div.class('min-w-0').children(skeleton(h, { height: 14 })),
          h.div.class('min-w-0').children(skeleton(h, { height: 14 })),
        ),
      skeleton(h, { height: 13 }),
      skeleton(h, { height: 13 }),
    );
}

export const RoleScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, model) => {
      const { tree } = model;
      const { roleId } = h.props;
      if (!model.hydrated || !tree) {
        return Shared.bankPage(h, 'Role', roleSkeleton(h), { back: Shared.bankBack });
      }
      const node = tree.roles.find((item) => item.role.id === roleId);
      const report = Shared.BankImportReport(h, { props: { place: roleId, fallback: false } });
      if (!node) {
        return Shared.bankPage(
          h,
          model.discarded ? 'Role removed' : 'Role not found',
          [
            report,
            emptyState(h, {
              title: model.discarded
                ? 'This role was empty, so it was removed'
                : 'This role is not in your bank',
              description: model.discarded
                ? 'Add a role from the knowledge bank when you are ready.'
                : 'The link may be old, or the role was deleted.',
              action: Shared.bankLink(h, Studio.studioPaths.bank, 'Open knowledge bank'),
            }),
          ],
          { back: Shared.bankBack },
        );
      }
      const { role, projects } = node;
      const side = RoleKind.isSideRole(role);
      const noun = side ? 'side project' : 'role';
      const facts = projects.reduce((sum, project) => sum + project.facts.length, 0);
      const linked = Array.isReadonlyArrayNonEmpty(projects)
        ? `, its ${SharedCommand.countLabel(projects.length, 'project')} and their ${SharedCommand.countLabel(facts, 'fact')}`
        : '';
      const uses = Rollup.technologiesOf(
        projects.map((item) => item.project),
        [role],
        model.technologies,
      );
      return Shared.bankPage(
        h,
        role.employer.trim() || (side ? 'New side project' : 'New role'),
        [
          Shared.saveStatus(
            h,
            h.isRunning(ScreenModel.ChangeRole) ||
              h.isRunning(SharedCommand.BankPrivacy) ||
              model.dirtyFields.length > 0,
            model.edited,
            model.error,
          ),
          report,
          Shared.bankSection(h, side ? 'Side project' : 'Role', roleFields(h, role, model)),
          !side &&
            Shared.coachList(
              h,
              Coach.roleChecks(
                role,
                tree.roles.map((item) => item.role),
              ),
            ),
          projectsSection(h, node),
          Array.isReadonlyArrayNonEmpty(uses) &&
            Shared.bankSection(
              h,
              'Technologies',
              h.div
                .class('flex flex-wrap gap-2')
                .children(
                  uses.map((item) =>
                    h.span
                      .key(item.key)
                      .class(
                        'rounded-control bg-surface-raised px-2 py-0.5 text-caption text-fg-muted',
                      )
                      .children(item.name),
                  ),
                ),
            ),
          Shared.deleteControl(
            h,
            `Delete ${noun}`,
            `Delete this ${noun}${linked}?`,
            ScreenModel.Message.ClickedDelete(),
            `delete-role-${role.id}`,
          ),
        ],
        { back: Shared.bankBack },
      );
    },
  })
  .pipe(Component.provide(ScreenModel.layers));
