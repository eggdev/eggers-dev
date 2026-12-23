import * as Studio from '@features/studio/gate';
import * as ScreenModel from '@features/studio/model/bank-screen';
import * as BankSearch from '@features/studio/model/bank-search';
import * as BankParts from '@features/studio/web/bank-parts';
import * as AgentStats from '@repo/bank/contract/agent-stats';
import * as StatsCheck from '@repo/bank/contract/agent-stats-check';
import * as StatsFacts from '@repo/bank/contract/agent-stats-facts';
import * as Checks from '@repo/bank/contract/checks';
import * as Coach from '@repo/bank/contract/coach';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Tree from '@repo/bank/contract/tree';
import * as Alert from '@repo/design-system/ui/web/alert';
import { badge } from '@repo/design-system/ui/web/badge';
import { button } from '@repo/design-system/ui/web/button';
import { collapsible } from '@repo/design-system/ui/web/collapsible';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { field } from '@repo/design-system/ui/web/field';
import { input } from '@repo/design-system/ui/web/input';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import { Array } from 'effect';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

export const {
  BankImportReport,
  bankBack,
  bankField,
  bankLink,
  bankMonth,
  bankPage,
  bankSection,
  coachList,
  countLabel,
  deleteControl,
  privacySwitch,
  saveStatus,
} = BankParts;

function projectRow<M>(h: Html.H<M>, hit: BankSearch.ProjectHit) {
  const { project, facts, matches } = hit;
  const snippet = matches[0]?.text;
  const meta =
    project.private || snippet
      ? h.span
          .class('flex min-w-0 items-center gap-2')
          .children(
            project.private && badge(h).children('Private'),
            snippet && h.span.class('truncate').children(snippet),
          )
      : undefined;
  return h.div
    .attrs({ role: 'listitem' })
    .key(project.id)
    .class('pl-4')
    .children(
      Workspace.row(h, {
        title: project.name.trim() || 'Untitled project',
        href: Studio.studioPaths.project(project.id),
        ...(meta ? { meta } : {}),
        updated: countLabel(facts.length, 'fact'),
      }),
    );
}

function roleGroup<M>(h: Html.H<M>, hit: BankSearch.BankHits['roles'][number], side: boolean) {
  const { role, projects } = hit;
  const name = role.employer.trim() || (side ? 'Untitled side project' : 'Untitled role');
  const host = Checks.websiteLabel(role.website ?? '');
  const detail = [role.title.trim(), Checks.datesLabel(role)].filter(Boolean).join(', ');
  const meta =
    role.private || detail || host
      ? h.span
          .class('flex min-w-0 items-center gap-2')
          .children(
            role.private && badge(h).children('Private'),
            detail && h.span.class('truncate').children(detail),
            !detail && host && h.span.class('truncate').children(host),
          )
      : undefined;
  return h.section
    .key(role.id)
    .class('flex flex-col')
    .children(
      Workspace.row(h, {
        title: name,
        href: Studio.studioPaths.role(role.id),
        ...(meta ? { meta } : {}),
        updated: countLabel(projects.length, 'project'),
      }),
      Array.isReadonlyArrayNonEmpty(projects) &&
        h.div.attrs({ role: 'list' }).children(projects.map((project) => projectRow(h, project))),
    );
}

type Msg = typeof ScreenModel.Message.Type;
type BankModel = typeof ScreenModel.definition.model.Type;

function addButton(h: Html.H<Msg>, textLabel: string, kind: 'job' | 'side' | 'project') {
  return button(h, {
    variant: 'secondary',
    size: 'sm',
    label: textLabel,
    disabled: h.isRunning(ScreenModel.AddBankRecord),
    onPress: ScreenModel.Message.ClickedAdd({ kind }),
  });
}

function summaryOf(tree: Tree.BankTree, jobCount: number, sideCount: number) {
  const summary = [
    countLabel(jobCount, 'role'),
    countLabel(Tree.projectsIn(tree).length, 'project'),
  ];
  if (sideCount) {
    summary.splice(1, 0, countLabel(sideCount, 'side project'));
  }
  return `${summary.join(', ')} and ${countLabel(Tree.factCountOf(tree), 'fact')}`;
}

function searchField(h: Html.H<Msg>, query: string) {
  return field(h, {
    label: 'Search your bank',
    htmlFor: 'bank-search',
    children: input(h)
      .attrs({
        type: 'search',
        placeholder: 'Employer, title, project or fact',
        autocomplete: 'off',
      })
      .value(query)
      .on('input', ({ value }) => ScreenModel.Message.TypedSearch({ query: value })),
  });
}

function credentialLink(h: Html.H<Msg>, { education, certifications }: BankModel['credentials']) {
  const schools = education.length;
  const certs = certifications.length;
  const detail =
    schools || certs
      ? `${countLabel(schools, 'school')}, ${countLabel(certs, 'certification')}`
      : 'Add schools and certifications';
  return Workspace.row(h, {
    title: 'Education and certifications',
    href: Studio.studioPaths.credentials,
    meta: h.span.class('truncate').children(detail),
  });
}

function bankGroups(h: Html.H<Msg>, hits: BankSearch.BankHits) {
  const jobs = hits.roles.filter(({ role }) => !RoleKind.isSideRole(role));
  const side = hits.roles.filter(({ role }) => RoleKind.isSideRole(role));
  return [
    ...jobs.map((hit) => roleGroup(h, hit, false)),
    Array.isReadonlyArrayNonEmpty(side) &&
      bankSection(
        h,
        'Side projects',
        side.map((hit) => roleGroup(h, hit, true)),
        addButton(h, 'Add side project', 'side'),
      ),
    Array.isReadonlyArrayNonEmpty(hits.outside) &&
      bankSection(
        h,
        'No employer',
        h.div.attrs({ role: 'list' }).children(hits.outside.map((hit) => projectRow(h, hit))),
        addButton(h, 'Add a project', 'project'),
      ),
  ];
}

function bankCoach(h: Html.H<Msg>, tree: Tree.BankTree) {
  const roles = tree.roles.map(({ role }) => role);
  const warnings = [
    ...roles
      .filter((role) => !RoleKind.isSideRole(role))
      .flatMap((role) =>
        Coach.roleChecks(role, roles).map((check) => ({
          key: `${role.id}-${check.key}`,
          check,
          href: Studio.studioPaths.role(role.id),
          name: role.employer.trim() || 'Untitled role',
        })),
      ),
    ...Tree.projectsIn(tree).flatMap(({ project, facts }) =>
      Coach.projectChecks(project, facts).map((check) => ({
        key: `${project.id}-${check.key}`,
        check,
        href: Studio.studioPaths.project(project.id),
        name: project.name.trim() || 'Untitled project',
      })),
    ),
  ];
  return (
    Array.isReadonlyArrayNonEmpty(warnings) &&
    collapsible(h, {
      key: 'bank-writing-coach',
      view: (panel) =>
        panel.root(h.div.class('flex flex-col gap-2 border-t border-line pt-4')).children(
          panel.trigger(
            button(h, {
              variant: 'ghost',
              size: 'sm',
              label: `Writing coach (${warnings.length})`,
              className: 'self-start',
            }),
          ),
          panel.content(h.div.attrs({ role: 'list' }).class('flex flex-col')).children(
            warnings.map(({ key, href, name, check }) =>
              h.div
                .attrs({ role: 'listitem' })
                .key(key)
                .children(
                  Workspace.row(h, {
                    title: `${name}: ${check.problem}`,
                    href,
                  }),
                ),
            ),
          ),
        ),
    })
  );
}

function bankSkeleton<M>(h: Html.H<M>) {
  return h.div
    .key('bank-skeleton')
    .attrs({ role: 'status', 'aria-label': 'Loading knowledge bank' })
    .class('flex flex-col gap-4')
    .children(
      skeleton(h, { height: 9, width: '100%' }),
      h.div
        .class('flex flex-col gap-2')
        .children(
          skeleton(h, { height: 13 }),
          skeleton(h, { height: 13 }),
          skeleton(h, { height: 13 }),
          skeleton(h, { height: 13 }),
        ),
    );
}

function bankContent(
  h: Html.H<Msg>,
  tree: Tree.BankTree,
  query: string,
  { credentials }: BankModel,
) {
  const words = BankSearch.wordsOf(query);
  const hits = BankSearch.searchBank(tree, words);
  const empty = Array.isReadonlyArrayEmpty(tree.roles) && Array.isReadonlyArrayEmpty(tree.outside);
  const searching = Array.isReadonlyArrayNonEmpty(words);
  const noMatch =
    searching && Array.isReadonlyArrayEmpty(hits.roles) && Array.isReadonlyArrayEmpty(hits.outside);
  const sideCount = tree.roles.filter(({ role }) => RoleKind.isSideRole(role)).length;
  return [
    empty
      ? emptyState(h, {
          title: 'Your knowledge bank is empty',
          description:
            'Add a role with your employer, title, and dates to start recording projects and facts.',
          action: addButton(h, 'Add your first role', 'job'),
        })
      : searchField(h, query),
    Typography.muted(h)
      .attrs({ role: 'status', 'aria-live': 'polite' })
      .children(
        !empty &&
          (searching
            ? `${hits.count} ${hits.count === 1 ? 'match' : 'matches'} for “${query.trim()}”`
            : summaryOf(tree, tree.roles.length - sideCount, sideCount)),
      ),
    noMatch &&
      emptyState(h, {
        title: `Nothing in your bank matches “${query.trim()}”`,
        description: 'Try another employer, title, project name, or keyword.',
        action: button(h, {
          variant: 'secondary',
          label: 'Clear search',
          onPress: ScreenModel.Message.TypedSearch({ query: '' }),
        }),
      }),
    ...bankGroups(h, hits),
    !searching && bankCoach(h, tree),
    !noMatch && credentialLink(h, credentials),
  ];
}

export const BankScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, model) =>
      bankPage(
        h,
        'Knowledge bank',
        [
          BankImportReport(h, { props: { place: '', fallback: true } }),
          h.div.attrs({ role: 'status', 'aria-live': 'polite' }).children(
            model.failed &&
              Alert.alert(h, {
                variant: 'destructive',
                size: 'sm',
                description: 'The record was not added. Try again.',
              }),
          ),
          model.hydrated && model.tree
            ? h.div
                .key('bank-content')
                .class('flex flex-col gap-4')
                .children(bankContent(h, model.tree, h.props.q ?? '', model))
            : bankSkeleton(h),
        ],
        {
          actions: h.div
            .class('flex flex-wrap gap-2')
            .children(
              bankLink(h, Studio.studioPaths.importWork, 'Import career data'),
              addButton(h, 'Add a role', 'job'),
            ),
        },
      ),
  })
  .pipe(Component.provide(ScreenModel.layers));

function agentRows<M>(
  h: Html.H<M>,
  title: string,
  rows: ReadonlyArray<{ key: string; label: string; value: string }>,
) {
  return h.div
    .class('flex flex-col gap-1')
    .children(
      Typography.h3(h).children(title),
      h.dl.children(
        rows.map(({ key, label: rowLabel, value }) =>
          h.div
            .key(key)
            .class('py-1 text-caption')
            .children(
              h.dt.class('font-medium').children(rowLabel),
              h.dd.class('text-fg-muted').children(value),
            ),
        ),
      ),
    );
}

const formatTokens = (tokens: AgentStats.Tokens) => {
  const cost = tokens.costUsd.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });
  return `${StatsFacts.tokenText(tokens.total)} tokens (${cost} estimated)`;
};

export function agentStatsPanel<M>(h: Html.H<M>, stats: AgentStats.AgentStats) {
  const read = StatsCheck.readAgentStats(stats.document, Date.parse(stats.asOf));
  const document = 'document' in read ? read.document : null;
  const usage = document?.usage;
  const t3 = document?.t3;
  const github = document?.github;
  return bankSection(h, 'Usage summary', [
    Typography.muted(h).children(`Updated ${StatsFacts.dayText(stats.asOf.slice(0, 10))}`),
    usage &&
      agentRows(
        h,
        `Usage from ${StatsFacts.dayText(usage.since)} to ${StatsFacts.dayText(usage.until)}`,
        [
          ...usage.agents.map((item) => ({
            key: item.agent,
            label: AgentStats.agentNames[item.agent],
            value: formatTokens(item.last90Days),
          })),
          ...usage.machines.map((machine) => ({
            key: machine.host,
            label: `${machine.label}, since ${StatsFacts.dayText(machine.since)}`,
            value: machine.agents
              .map(
                (item) =>
                  `${AgentStats.agentNames[item.agent]}: ${StatsFacts.tokenText(item.tokens.total)} tokens, ${StatsFacts.countText(item.sessions)} sessions`,
              )
              .join('; '),
          })),
        ],
      ),
    t3 &&
      agentRows(
        h,
        'Coding sessions',
        t3.agents.map((item) => ({
          key: item.agent,
          label: AgentStats.agentNames[item.agent],
          value: `${StatsFacts.countText(item.runs)} runs, ${StatsFacts.countText(item.agentHours)} hours, ${StatsFacts.countText(item.merged)} merged pull requests`,
        })),
      ),
    github &&
      agentRows(
        h,
        'GitHub activity',
        github.agents.map((item) => ({
          key: item.agent,
          label: AgentStats.agentNames[item.agent],
          value: `${StatsFacts.countText(item.commits)} commits, ${StatsFacts.countText(item.pullRequests)} pull requests`,
        })),
      ),
  ]);
}
