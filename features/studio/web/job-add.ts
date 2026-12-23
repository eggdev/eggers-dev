import * as Studio from '@features/studio/gate';
import * as ScreenModel from '@features/studio/model/job-add-screen';
import * as Work from '@features/studio/web/jobs';
import { field } from '@repo/design-system/ui/web/field';
import { input } from '@repo/design-system/ui/web/input';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import * as Boards from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message, draft } = ScreenModel;

const fields = [
  { key: 'url', label: 'Link to the posting', max: Jobs.jobsLimits.link },
  { key: 'title', label: 'Title', max: Jobs.jobsLimits.title },
  { key: 'company', label: 'Company', max: Jobs.jobsLimits.company },
  { key: 'place', label: 'Place', max: Jobs.jobsLimits.place },
] satisfies ReadonlyArray<{
  readonly key: keyof typeof draft.Type;
  readonly label: string;
  readonly max: number;
}>;

export const JobAddScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, model) =>
      Workspace.collection(h, {
        title: 'Add a job',
        back: h.a.attr('href', Studio.studioPaths.jobs).class(Work.linkStyle).children('Jobs'),
        children: h.div.class('@container').children(
          h.form
            .class('grid w-full gap-4 @md:grid-cols-2')
            .on('submit', Message.Submitted(), { preventDefault: true })
            .children(
              ...fields.map(({ key, label, max }) =>
                h.div
                  .key(key)
                  .class('flex flex-col gap-2')
                  .children(
                    field(h, {
                      htmlFor: h.id('job-add', key),
                      label,
                      tooltip:
                        key === 'url'
                          ? `The studio reads posting links from ${Boards.supportedBoards}. For other jobs, enter at least a title or company.`
                          : undefined,
                      disabled: model.pending,
                      children: input(h, { disabled: model.pending })
                        .attrs({
                          type: 'text',
                          inputmode: key === 'url' ? 'url' : undefined,
                          maxlength: String(max),
                          autocomplete: 'off',
                        })
                        .value(model.draft[key])
                        .on('input', ({ value }) => Message.Typed({ field: key, value })),
                    }),
                  ),
              ),
              field(h, {
                htmlFor: h.id('job-add', 'posting'),
                label: 'Posting text',
                className: '@md:col-span-2',
                disabled: model.pending,
                children: textarea(h, { disabled: model.pending })
                  .attrs({ rows: '8', maxlength: String(Jobs.jobsLimits.posting) })
                  .value(model.draft.posting)
                  .on('input', ({ value }) => Message.Typed({ field: 'posting', value })),
              }),
              h.div
                .class('flex flex-col gap-2 @md:col-span-2')
                .children(
                  Work.liveStatus(h, model.problem || (model.pending ? 'Adding job…' : '')),
                  Work.submitButton(h, 'Add job', model.pending),
                ),
            ),
        ),
      }),
  })
  .pipe(Component.provide(ScreenModel.layers));
