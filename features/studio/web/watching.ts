import * as Studio from '@features/studio/gate';
import * as ScreenModel from '@features/studio/model/watching-screen';
import * as Work from '@features/studio/web/jobs';
import * as SelectField from '@features/studio/web/select-field';
import { button } from '@repo/design-system/ui/web/button';
import * as Checkbox from '@repo/design-system/ui/web/checkbox';
import { collapsible } from '@repo/design-system/ui/web/collapsible';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { field } from '@repo/design-system/ui/web/field';
import { heading } from '@repo/design-system/ui/web/heading';
import { input } from '@repo/design-system/ui/web/input';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import * as Applications from '@repo/jobs/contract/applications';
import * as Boards from '@repo/jobs/contract/boards';
import * as Career from '@repo/jobs/contract/career-direction';
import * as Stops from '@repo/jobs/contract/hard-stops';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as SearchLinks from '@repo/jobs/contract/search-links';
import * as Sources from '@repo/jobs/contract/sources';
import { Array } from 'effect';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message } = ScreenModel;
type Msg = typeof Message.Type;

function toggle(
  h: Html.H<Msg>,
  key: string,
  label: string,
  checked: boolean,
  change: (checked: boolean) => Msg,
  disabled = false,
) {
  return Checkbox.checkbox(h, {
    key,
    label,
    checked,
    disabled,
    onCheckedChange: (next) => change(next),
  });
}

function preferencesText(
  h: Html.H<Msg>,
  name: ScreenModel.TextField,
  label: string,
  value: string,
) {
  const type = name === 'payFloor' ? 'number' : 'text';
  return field(h, {
    htmlFor: h.id('pref', name),
    label,
    children: input(h)
      .attrs({
        type,
        min: type === 'number' ? '0' : undefined,
        max: type === 'number' ? String(Stops.hardStopLimits.payFloor) : undefined,
      })
      .value(value)
      .on('input', ({ value: raw }) => Message.PreferenceTyped({ field: name, raw }))
      .on('change', ({ value: raw }) => Message.PreferenceCommitted({ field: name, raw })),
  });
}

function toggled<T>(values: ReadonlyArray<T>, item: T, checked: boolean) {
  return checked
    ? [...values.filter((value) => value !== item), item]
    : values.filter((value) => value !== item);
}

type State = typeof ScreenModel.definition.model.Type;

function companyRows(h: Html.H<Msg>, companies: State['companies']) {
  return h.div.attr('role', 'list').children(
    companies.map((company) =>
      h.div
        .key(company.id)
        .attr('role', 'listitem')
        .children(
          Workspace.row(h, {
            title: company.name,
            href: Studio.studioPaths.company(company.id),
            meta: company.lastProblem
              ? Boards.problemSentences[company.lastProblem]
              : h.span
                  .class('flex flex-wrap gap-x-2 gap-y-1')
                  .children(
                    h.span.children(`${company.lastPostingCount} postings`),
                    h.span.children(`${company.lastKeptCount} kept`),
                  ),
            actions: button(h, {
              variant: 'secondary',
              label: 'Stop watching',
              accessibleName: `Stop watching ${company.name}`,
              onPress: Message.WatchRemoved({ id: company.id }),
            }),
          }),
        ),
    ),
  );
}

function watchedList(h: Html.H<Msg>, model: State) {
  const { companies } = model;
  if (companies.length === 0) {
    return emptyState(h, {
      title: 'You watch no company yet',
      action: h.a.attr('href', '#watch-company').class(Work.linkStyle).children('Watch a company'),
    });
  }
  return h.div.children(
    companyRows(h, companies.slice(0, 8)),
    companies.length > 8 &&
      collapsible(h, {
        key: 'more-watches',
        view: ({ root, trigger, content, open }) =>
          root().children(
            content().children(companyRows(h, companies.slice(8))),
            trigger()
              .class('min-h-11 text-accent-text underline underline-offset-4')
              .children(open ? 'Show fewer companies' : 'Show more companies'),
          ),
      }),
  );
}

export const WatchingScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, model) => {
      const { preferences, drafts, pull } = model;
      const searchLinks = SearchLinks.searchLinksOf(preferences);
      const prefField = (name: ScreenModel.TextField, label: string) =>
        preferencesText(h, name, label, drafts[name]);
      const pullText = pull?.running
        ? 'Reading watched job boards…'
        : (pull?.finishedAt && `Last pull ${pull.finishedAt.slice(0, 10)}`) || '';
      return Workspace.collection(h, {
        title: 'Watching',
        back: h.a.attr('href', Studio.studioPaths.jobs).class(Work.linkStyle).children('Jobs'),
        action: h.a
          .attr('href', Studio.studioPaths.companies)
          .class(Work.linkStyle)
          .children('Browse companies'),
        children: model.hydrated
          ? h.div
              .key('watching-content')
              .class('flex w-full flex-col gap-6')
              .children(
                h.section.class('flex flex-col gap-2').children(
                  heading(h, 2).children('Job pull'),
                  button(h, {
                    variant: 'primary',
                    label: 'Pull jobs now',
                    accessibleName: 'Pull jobs now',
                    disabled: model.pulling || pull?.running === true,
                    onPress: Message.PullRequested(),
                    className: 'self-start',
                  }),
                  Work.liveStatus(h, pull?.running ? pullText : model.status.pull || pullText),
                ),
                h.section.class('flex flex-col gap-3 border-t border-line pt-4').children(
                  heading(h, 2).children('Watched companies'),
                  watchedList(h, model),
                  h.form
                    .id('watch-company')
                    .class('flex flex-col gap-3')
                    .on('submit', Message.WatchAdded(), { preventDefault: true })
                    .children(
                      Typography.h3(h).children('Watch a company'),
                      field(h, {
                        htmlFor: h.id('watch', 'link'),
                        label: 'Job board link',
                        tooltip: `Supported boards include ${Boards.supportedBoards}.`,
                        children: input(h)
                          .attrs({ inputmode: 'url', maxlength: String(Jobs.jobsLimits.link) })
                          .value(model.link)
                          .on('input', ({ value }) =>
                            Message.CompanyTyped({ field: 'link', value }),
                          ),
                      }),
                      field(h, {
                        htmlFor: h.id('watch', 'name'),
                        label: 'Company name',
                        children: input(h)
                          .attr('maxlength', String(Jobs.jobsLimits.company))
                          .value(model.name)
                          .on('input', ({ value }) =>
                            Message.CompanyTyped({ field: 'name', value }),
                          ),
                      }),
                      Work.submitButton(h, 'Watch company', model.adding, 'secondary'),
                      Work.liveStatus(h, model.status.watch),
                    ),
                ),
                h.section.class('flex flex-col gap-2 border-t border-line pt-4').children(
                  heading(h, 2).children('Other job sources'),
                  ...Sources.sourceIds.map((id) => {
                    const source = model.sources.find((item) => item.id === id);
                    return h.div.key(id).children(
                      toggle(
                        h,
                        `source-${id}`,
                        Sources.sourceNames[id],
                        source?.enabled ?? false,
                        (enabled) => Message.SourceChanged({ id, enabled }),
                        !source,
                      ),
                      source?.problem &&
                        Typography.muted(h).children(
                          Sources.sourceProblemSentences[source.problem],
                        ),
                    );
                  }),
                  Work.liveStatus(h, model.status.sources),
                ),
                searchLinks.length > 0 &&
                  h.section.class('flex flex-col gap-2 border-t border-line pt-4').children(
                    heading(h, 2).children('Search beyond catalog'),
                    h.div
                      .attr('role', 'list')
                      .class('flex flex-wrap gap-x-4 gap-y-2')
                      .children(
                        searchLinks.map((link) =>
                          h.div
                            .key(link.id)
                            .attr('role', 'listitem')
                            .children(
                              h.a
                                .attrs({
                                  href: link.href,
                                  target: '_blank',
                                  rel: 'noopener noreferrer',
                                  title: link.detail,
                                })
                                .class(Work.linkStyle)
                                .children(link.label),
                            ),
                        ),
                      ),
                  ),
                h.section.class('flex flex-col gap-3 border-t border-line pt-4').children(
                  heading(h, 2).children('Preferences'),
                  prefField('titleWords', 'Title words'),
                  prefField('excludedWords', 'Words that rule a title out'),
                  prefField('places', 'Places to accept'),
                  toggle(h, 'remote', 'Remote jobs count', preferences.remote, (remote) =>
                    Message.OptionsChanged({ value: { remote } }),
                  ),
                  prefField('leftOut', 'Companies to leave out'),
                  Work.liveStatus(h, model.status.preferences),
                ),
                h.section.class('flex flex-col gap-3 border-t border-line pt-4').children(
                  heading(h, 2).children('Career direction'),
                  prefField('targetProblems', 'Problems you want to work on'),
                  prefField('careerDirection', 'Career direction (3–5 years)'),
                  prefField('workPace', 'Hours, pressure, and work pace'),
                  h.fieldset.children(
                    h.legend.children('Preferred company stages'),
                    Career.companyStages.map((stage) =>
                      toggle(
                        h,
                        `stage-${stage}`,
                        Career.companyStageLabels[stage],
                        preferences.targetStages.includes(stage),
                        (checked) =>
                          Message.OptionsChanged({
                            value: {
                              targetStages: toggled(preferences.targetStages, stage, checked),
                            },
                          }),
                      ),
                    ),
                  ),
                  h.fieldset.children(
                    h.legend.children('Career priorities'),

                    Career.careerPriorities.map((item) => {
                      const rank = preferences.priorities.indexOf(item);
                      const label = Career.careerPriorityLabels[item];
                      return toggle(
                        h,
                        `priority-${item}`,
                        rank === -1 ? label : `${rank + 1}. ${label}`,
                        rank !== -1,
                        (checked) =>
                          Message.OptionsChanged({
                            value: { priorities: toggled(preferences.priorities, item, checked) },
                          }),
                      );
                    }),
                  ),
                  Work.liveStatus(h, model.status.career),
                ),
                h.section.class('flex flex-col gap-3 border-t border-line pt-4').children(
                  heading(h, 2).children('Hard stops'),
                  Array.isReadonlyArrayNonEmpty(preferences.places) &&
                    Typography.muted(h).children(
                      `An on-site or hybrid job must be in one of your places: ${preferences.places.join(', ')}.`,
                    ),
                  prefField('authorizedIn', 'Countries where you may work'),
                  toggle(
                    h,
                    'needsSponsorship',
                    'I need visa sponsorship',
                    preferences.needsSponsorship,
                    (needsSponsorship) => Message.OptionsChanged({ value: { needsSponsorship } }),
                  ),
                  h.div.class('flex flex-wrap gap-3').children(
                    prefField('payFloor', 'Lowest yearly pay'),
                    SelectField.selectField(
                      h,
                      'Currency',
                      preferences.payCurrency,
                      Stops.payCurrencies.map((value) => ({ value, label: value })),
                      (raw) => {
                        const payCurrency = Stops.payCurrencies.find(
                          (currency) => currency === raw,
                        );
                        return payCurrency
                          ? Message.OptionsChanged({ value: { payCurrency } })
                          : undefined;
                      },
                    ),
                  ),
                  h.fieldset.children(
                    h.legend.children('Workplaces you take'),
                    Applications.workplaces.map((item) =>
                      toggle(
                        h,
                        `workplace-${item}`,
                        item,
                        preferences.workplaces.includes(item),
                        (checked) =>
                          Message.OptionsChanged({
                            value: { workplaces: toggled(preferences.workplaces, item, checked) },
                          }),
                      ),
                    ),
                  ),
                  Work.liveStatus(h, model.status.stops),
                ),
              )
          : h.div
              .key('watching-skeleton')
              .attrs({ role: 'status', 'aria-busy': 'true', 'aria-label': 'Watched companies' })
              .children(skeleton(h, { height: 12 })),
      });
    },
  })
  .pipe(Component.provide(ScreenModel.layers));
