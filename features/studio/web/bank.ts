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
import { badge } from '@repo/design-system/ui/web/badge';
import { button } from '@repo/design-system/ui/web/button';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { heading } from '@repo/design-system/ui/web/heading';
import { input } from '@repo/design-system/ui/web/input';
import { label } from '@repo/design-system/ui/web/label';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { text } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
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
  return h.div
    .attrs({ role: 'listitem' })
    .key(project.id)
    .class('border-t border-line')
    .children(
      h.a
        .attr('href', Studio.studioPaths.project(project.id))
        .class('flex items-start justify-between gap-3 px-5 py-2')
        .children(
          h.div.children(
            text(h).children(project.name.trim() || 'Untitled project'),
            matches.slice(0, 2).map((fact) => Typography.muted(h).key(fact.id).children(fact.text)),
          ),
          project.private && badge(h).children('Private'),
          h.span
            .class('shrink-0 text-caption text-fg-muted')
            .children(countLabel(facts.length, 'fact')),
        ),
    );
}

function roleGroup<M>(h: Html.H<M>, hit: BankSearch.BankHits['roles'][number], side: boolean) {
  const { role, projects } = hit;
  const name = role.employer.trim() || (side ? 'Untitled side project' : 'Untitled role');
  const title = side ? Typography.h3(h) : Typography.h2(h);
  const host = Checks.websiteLabel(role.website ?? '');
  const detail = [role.title.trim(), Checks.datesLabel(role)].filter(Boolean).join(', ');
  return h.section
    .key(role.id)
    .class('rounded-surface border border-line')
    .children(
      h.a
        .attr('href', Studio.studioPaths.role(role.id))
        .class('flex items-center justify-between gap-2 px-4 py-3')
        .children(
          h.div.children(
            title.children(name),
            host && Typography.muted(h).children(host),
            detail && Typography.muted(h).children(detail),
          ),
          role.private && badge(h).children('Private'),
        ),
      Array.isReadonlyArrayNonEmpty(projects)
        ? h.div.attrs({ role: 'list' }).children(projects.map((project) => projectRow(h, project)))
        : h.div
            .class('border-t border-line px-5 py-2')
            .children(Typography.muted(h).children('No projects yet')),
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
  return h.div.class('flex flex-col gap-1').children(
    label(h, { htmlFor: 'bank-search' }).children('Search your bank'),
    input(h)
      .attrs({
        id: 'bank-search',
        type: 'search',
        placeholder: 'Employer, title, project or fact',
        autocomplete: 'off',
      })
      .value(query)
      .on('input', ({ value }) => ScreenModel.Message.TypedSearch({ query: value })),
  );
}

function credentialLink(h: Html.H<Msg>, { education, certifications }: BankModel['credentials']) {
  const schools = education.length;
  const certs = certifications.length;
  return h.a
    .attr('href', Studio.studioPaths.credentials)
    .class('rounded-surface border border-line p-4')
    .children(
      heading(h, 2).children('Education and certifications'),
      Typography.muted(h).children(
        schools || certs
          ? `${countLabel(schools, 'school')} and ${countLabel(certs, 'certification')}`
          : 'Add your schools and certifications',
      ),
    );
}

function bankGroups(h: Html.H<Msg>, hits: BankSearch.BankHits, searching: boolean) {
  const jobs = hits.roles.filter(({ role }) => !RoleKind.isSideRole(role));
  const side = hits.roles.filter(({ role }) => RoleKind.isSideRole(role));
  const hasSide = Array.isReadonlyArrayNonEmpty(side);
  return [
    ...jobs.map((hit) => roleGroup(h, hit, false)),
    (!searching || hasSide) &&
      bankSection(
        h,
        'Side projects',
        [
          Typography.muted(h).children(
            hasSide
              ? 'Your own work, apart from any employer'
              : 'None yet. Add your own work, such as an app you built.',
          ),
          ...side.map((hit) => roleGroup(h, hit, true)),
        ],
        addButton(h, 'Add a side project', 'side'),
      ),
    (!searching || Array.isReadonlyArrayNonEmpty(hits.outside)) &&
      bankSection(
        h,
        'No employer',
        [
          Typography.muted(h).children('Projects that belong to no role'),
          h.div.attrs({ role: 'list' }).children(hits.outside.map((hit) => projectRow(h, hit))),
        ],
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
    h.details.class('rounded-surface border border-line p-3').children(
      h.summary.class('cursor-pointer font-medium').children('Writing coach'),
      h.div
        .attrs({ role: 'list' })
        .class('flex flex-col gap-2 pt-2')
        .children(
          warnings.map(({ key, href, name, check }) =>
            h.div
              .attrs({ role: 'listitem' })
              .key(key)
              .children(
                h.a.attr('href', href).class('underline').children(`${name} — ${check.problem}`),
              ),
          ),
        ),
    )
  );
}

function bankContent(h: Html.H<Msg>, tree: Tree.BankTree, { query, credentials }: BankModel) {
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
            'Your work lives here as roles, projects and facts. Start with a role: the employer, your title and when you worked there.',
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
        description:
          'Search looks at employers, titles, project names and facts. Try another word.',
        action: button(h, {
          variant: 'secondary',
          label: 'Clear search',
          onPress: ScreenModel.Message.TypedSearch({ query: '' }),
        }),
      }),
    ...bankGroups(h, hits, searching),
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
          text(h)
            .attrs({ role: 'status', 'aria-live': 'polite' })
            .children(model.failed && 'The record was not added. Try again.'),
          model.tree
            ? h.div.class('flex flex-col gap-4').children(bankContent(h, model.tree, model))
            : skeleton(h),
        ],
        {
          actions: h.div
            .class('flex flex-wrap gap-2')
            .children(
              bankLink(h, Studio.studioPaths.importWork, 'Import'),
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
  return `${StatsFacts.tokenText(tokens.total)} tokens: ${StatsFacts.tokenText(tokens.cachedInput + tokens.cacheCreation)} cached context, ${StatsFacts.tokenText(tokens.output)} output, ${StatsFacts.tokenText(tokens.uncachedInput)} new input. About ${cost} at API list prices.`;
};

export function agentStatsPanel<M>(h: Html.H<M>, stats: AgentStats.AgentStats) {
  const read = StatsCheck.readAgentStats(stats.document, Date.parse(stats.asOf));
  const document = 'document' in read ? read.document : null;
  const usage = document?.usage;
  const t3 = document?.t3;
  const github = document?.github;
  return bankSection(h, 'Agent stats', [
    Typography.muted(h).children(`Stats as of ${StatsFacts.dayText(stats.asOf.slice(0, 10))}`),
    Typography.muted(h).children(
      'Your agent use keeps these facts up to date each day. You can mark one Private or delete it, and the refresh respects that. The numbers are not edited by hand.',
    ),
    usage &&
      agentRows(
        h,
        `Tokens, ${StatsFacts.dayText(usage.since)} to ${StatsFacts.dayText(usage.until)}`,
        [
          ...usage.agents.map((item) => ({
            key: item.agent,
            label: AgentStats.agentNames[item.agent],
            value: formatTokens(item.last90Days),
          })),
          ...usage.machines.map((machine) => ({
            key: machine.host,
            label: `${machine.label}, from ${StatsFacts.dayText(machine.since)}${machine.source === 'raw-logs' ? ', counted from the session logs' : ''}`,
            value: machine.agents
              .map(
                (item) =>
                  `${AgentStats.agentNames[item.agent]} ${StatsFacts.tokenText(item.tokens.total)}, ${StatsFacts.countText(item.sessions)} sessions`,
              )
              .join(' · '),
          })),
        ],
      ),
    t3 &&
      agentRows(
        h,
        'T3 Code runs',
        t3.agents.map((item) => ({
          key: item.agent,
          label: AgentStats.agentNames[item.agent],
          value: `${StatsFacts.countText(item.runs)} runs in ${StatsFacts.countText(item.threads)} threads, ${StatsFacts.countText(item.agentHours)} agent hours, ${StatsFacts.countText(item.pullRequests)} linked pull requests (${StatsFacts.countText(item.merged)} merged). Models: ${item.models.join(', ')}.`,
        })),
      ),
    github &&
      agentRows(
        h,
        'GitHub attribution',
        github.agents.map((item) => ({
          key: item.agent,
          label: AgentStats.agentNames[item.agent],
          value: `${StatsFacts.countText(item.commits)} commits${item.firstCommit ? ` since ${StatsFacts.dayText(item.firstCommit)}` : ''}, ${StatsFacts.countText(item.pullRequests)} pull requests.`,
        })),
      ),
  ]);
}
