import * as Studio from '@features/studio/gate';
import * as ScreenModel from '@features/studio/model/watching-screen';
import * as Work from '@features/studio/web/jobs';
import { button } from '@repo/design-system/ui/web/button';
import * as Checkbox from '@repo/design-system/ui/web/checkbox';
import { field } from '@repo/design-system/ui/web/field';
import { heading } from '@repo/design-system/ui/web/heading';
import { input } from '@repo/design-system/ui/web/input';
import { text as bodyText } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Applications from '@repo/jobs/contract/applications';
import * as Boards from '@repo/jobs/contract/boards';
import * as Career from '@repo/jobs/contract/career-direction';
import * as Stops from '@repo/jobs/contract/hard-stops';
import * as Jobs from '@repo/jobs/contract/jobs';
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

export const WatchingScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, model) => {
      const { preferences, drafts, pull } = model;
      const prefField = (name: ScreenModel.TextField, label: string) =>
        preferencesText(h, name, label, drafts[name]);
      const pullText = pull?.running
        ? 'Reading watched job boards…'
        : pull?.finishedAt && `Last pull ${pull.finishedAt.slice(0, 10)}`;
      return h.main.class('workspace-collection').children(
        h.header
          .class('workspace-header')
          .children(
            h.a.attr('href', Studio.studioPaths.jobs).class(Work.linkStyle).children('Jobs'),
            Typography.h1(h).children('Watching'),
            h.a
              .attr('href', Studio.studioPaths.companies)
              .class(Work.linkStyle)
              .children('Browse companies'),
          ),
        h.div.class('flex w-full max-w-xl flex-col gap-6').children(
          Typography.muted(h).children(
            'The studio reads the job boards of your watched companies each hour.',
          ),
          Work.liveStatus(h, model.status),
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
            Work.liveStatus(h, pullText || ''),
          ),
          h.section.class('flex flex-col gap-3 border-t border-line pt-4').children(
            heading(h, 2).children('Watched companies'),
            Array.isReadonlyArrayEmpty(model.companies) &&
              bodyText(h).children(
                'You watch no company yet. Add the job board of a company you would like to work for.',
              ),
            h.div.attrs({ role: 'list', 'aria-label': 'Watched companies' }).children(
              model.companies.map((company) =>
                h.div
                  .key(company.id)
                  .attrs({ role: 'listitem' })
                  .class(
                    'flex flex-wrap items-center justify-between gap-3 border-b border-line py-3',
                  )
                  .children(
                    h.div.children(
                      h.a
                        .attr('href', Studio.studioPaths.company(company.id))
                        .class(Work.linkStyle)
                        .children(company.name),
                      Typography.muted(h).children(
                        company.lastProblem
                          ? Boards.problemSentences[company.lastProblem]
                          : `${company.lastPostingCount} postings · ${company.lastKeptCount} kept`,
                      ),
                    ),
                    button(h, {
                      variant: 'secondary',
                      label: 'Stop watching',
                      accessibleName: `Stop watching ${company.name}`,
                      onPress: Message.WatchRemoved({ id: company.id }),
                    }),
                  ),
              ),
            ),
            h.form
              .class('flex flex-col gap-3')
              .on('submit', Message.WatchAdded(), { preventDefault: true })
              .children(
                Typography.h3(h).children('Watch a company'),
                field(h, {
                  htmlFor: h.id('watch', 'link'),
                  label: 'Job board link',
                  children: input(h)
                    .attrs({ inputmode: 'url', maxlength: String(Jobs.jobsLimits.link) })
                    .value(model.link)
                    .on('input', ({ value }) => Message.CompanyTyped({ field: 'link', value })),
                }),
                field(h, {
                  htmlFor: h.id('watch', 'name'),
                  label: 'Company name',
                  children: input(h)
                    .attr('maxlength', String(Jobs.jobsLimits.company))
                    .value(model.name)
                    .on('input', ({ value }) => Message.CompanyTyped({ field: 'name', value })),
                }),
                Work.submitButton(h, 'Watch company', model.adding, 'secondary'),
              ),
          ),
          h.section.class('flex flex-col gap-2 border-t border-line pt-4').children(
            heading(h, 2).children('Past your watched companies'),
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
                  Typography.muted(h).children(Sources.sourceProblemSentences[source.problem]),
              );
            }),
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
                      value: { targetStages: toggled(preferences.targetStages, stage, checked) },
                    }),
                ),
              ),
            ),
            h.fieldset.children(
              h.legend.children('Career priorities'),
              Typography.muted(h).children('Select priorities in order, highest first.'),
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
              Work.selectField(
                h,
                'Currency',
                preferences.payCurrency,
                Stops.payCurrencies.map((value) => ({ value, label: value })),
                (raw) => {
                  const payCurrency = Stops.payCurrencies.find((currency) => currency === raw);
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
          ),
        ),
      );
    },
  })
  .pipe(Component.provide(ScreenModel.layers));
