import * as Studio from '@features/studio/gate';
import * as SharedCommand from '@features/studio/model/bank-screen';
import * as ScreenModel from '@features/studio/model/role-screen';
import * as Shared from '@features/studio/web/bank';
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
import { label } from '@repo/design-system/ui/web/label';
import * as List from '@repo/design-system/ui/web/list';
import { nativeSelect } from '@repo/design-system/ui/web/native-select';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { switchControl } from '@repo/design-system/ui/web/switch';
import * as Typography from '@repo/design-system/ui/web/typography';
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
  const field = (key: RoleText, textLabel: string, max: number, hint?: string) =>
    Shared.bankField(
      h,
      {
        id: `role-${key}`,
        label: textLabel,
        max,
        value: role[key] ?? '',
        track: role.id,
        ...(hint ? { hint } : {}),
        ...(model.fieldErrors[key] ? { error: model.fieldErrors[key] } : {}),
      },
      (value) => ScreenModel.Message.Edited({ field: key, value }),
    );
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
  return [
    switchControl(h, {
      key: 'side',
      label: 'Side project',
      checked: side,
      onCheckedChange: (value) => ScreenModel.Message.ChangedKind({ side: value }),
    }),
    field('employer', side ? 'Name' : 'Employer', Limits.bankLimits.employer),
    field(
      'website',
      'Website',
      Limits.bankLimits.website,
      side
        ? 'Its public link, such as an app store page or its own site.'
        : "The employer's site, such as nba.com.",
    ),
    website &&
      h.a
        .attrs({ href: website, target: '_blank', rel: 'noopener noreferrer' })
        .class('self-start underline')
        .children(Checks.websiteLabel(website)),
    !side && field('legalName', 'Legal name', Limits.bankLimits.employer),
    field('title', side ? 'Your part' : 'Title', Limits.bankLimits.title),
    ...(side
      ? []
      : [
          field('standardTitle', 'Standard title', Limits.bankLimits.title),
          field('location', 'Location', Limits.bankLimits.location),
          h.div.class('flex flex-col gap-1').children(
            label(h, { htmlFor: 'role-resume' }).children('On resumes'),
            nativeSelect(h, {
              value: role.resumeRole ?? '',
              attrs: { id: 'role-resume' },
              onChange: (value) => ScreenModel.Message.ChangedResume({ value }),
              children: resumeOptions,
            }),
          ),
        ]),
    month('start', 'Start'),
    switchControl(h, {
      key: 'current',
      label: side ? 'I still work on it' : 'I work here now',
      checked: current,
      onCheckedChange: (value) => ScreenModel.Message.ChangedCurrent({ current: value }),
    }),
    !current && month('end', 'End'),
    Shared.privacySwitch(h, {
      id: role.id,
      checked: role.private,
      pending: h.isRunning(SharedCommand.BankPrivacy, { id: role.id }),
      hint: `Keeps this ${side ? 'side project' : 'role'}, its projects and their facts off your public page. The studio still uses them.`,
      toggle: (value) => ScreenModel.Message.ChangedPrivacy({ value }),
    }),
  ];
}

function projectsSection(h: Html.H<Msg>, { role, projects }: Tree.RoleNode) {
  return Shared.bankSection(
    h,
    'Projects',
    Array.isReadonlyArrayNonEmpty(projects)
      ? List.list(h).children(
          projects.map(({ project, facts }) =>
            List.listItem(h)
              .key(project.id)
              .children(
                h.a
                  .attr('href', Studio.studioPaths.project(project.id))
                  .class('flex flex-1 justify-between gap-3 py-3')
                  .children(
                    h.span.children(project.name.trim() || 'Untitled project'),
                    project.private && badge(h).children('Private'),
                    h.span
                      .class('text-caption text-fg-muted')
                      .children(Shared.countLabel(facts.length, 'fact')),
                  ),
              ),
          ),
        )
      : Typography.muted(h).children(
          'No projects yet. A project is a named piece of work, told in four parts.',
        ),
    h.div.class('flex gap-2').children(
      Shared.bankLink(h, Studio.studioPaths.importToRole(role.id), 'Import'),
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

export const RoleScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, model) => {
      const { tree } = model;
      const { roleId } = h.props;
      if (!tree) {
        return Shared.bankPage(h, 'Role', skeleton(h), { back: Shared.bankBack });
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
                ? 'You left it before typing anything. Add a role from the knowledge bank when you are ready.'
                : 'The link may be old, or the role was deleted. Your roles are in the knowledge bank.',
              action: Shared.bankLink(h, Studio.studioPaths.bank, 'Open the knowledge bank'),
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
        ? `, its ${Shared.countLabel(projects.length, 'project')} and their ${Shared.countLabel(facts, 'fact')}`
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
          Typography.muted(h).children(
            side
              ? 'Your own work, apart from any employer, such as an app you built. Your public chat answers from it unless you mark it private.'
              : 'A time of work at one employer. Your public chat answers from it unless you mark it private.',
          ),
          Shared.saveStatus(
            h,
            h.isRunning(ScreenModel.ChangeRole) || h.isRunning(SharedCommand.BankPrivacy),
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
              "This role has a standard title, so a recruiter's parser can match it.",
            ),
          projectsSection(h, node),
          Shared.bankSection(
            h,
            'Technologies',
            h.div
              .class('flex flex-wrap gap-2')
              .children(
                Array.isReadonlyArrayNonEmpty(uses)
                  ? uses.map((item) => badge(h).key(item.key).children(item.name))
                  : 'No technologies yet.',
              ),
          ),
          Shared.deleteControl(
            h,
            `Delete ${noun}`,
            `Delete this ${noun}${linked}?`,
            ScreenModel.Message.ClickedDelete(),
          ),
        ],
        { back: Shared.bankBack },
      );
    },
  })
  .pipe(Component.provide(ScreenModel.layers));
