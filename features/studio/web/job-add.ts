import * as Studio from '@features/studio/gate';
import * as ScreenModel from '@features/studio/model/job-add-screen';
import * as Work from '@features/studio/web/jobs';
import { field } from '@repo/design-system/ui/web/field';
import { heading } from '@repo/design-system/ui/web/heading';
import { input } from '@repo/design-system/ui/web/input';
import { textArea } from '@repo/design-system/ui/web/text-area';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Boards from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message, linkNote, draft } = ScreenModel;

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
      h.main.class('workspace-collection').children(
        h.header
          .class('workspace-header')
          .children(
            h.a.attr('href', Studio.studioPaths.jobs).class(Work.linkStyle).children('Jobs'),
            Typography.h1(h).children('Add a job'),
          ),
        Typography.muted(h).children(
          `Paste the link to a posting on ${Boards.supportedBoards}, and the studio reads it. For any other job, type what you know. It starts at Found.`,
        ),
        h.form
          .class('flex w-full max-w-xl flex-col gap-4')
          .on('submit', Message.Submitted(), { preventDefault: true })
          .children(
            heading(h, 2).children('Posting'),
            ...fields.map(({ key, label, max }) =>
              h.div
                .key(key)
                .class('flex flex-col gap-2')
                .children(
                  field(h, {
                    htmlFor: h.id('job-add', key),
                    label,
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
                  key === 'url' && Work.liveStatus(h, linkNote(model.draft.url)),
                ),
            ),
            textArea(h, {
              id: h.id('job-add', 'posting'),
              label: 'Posting text',
              value: model.draft.posting,
              rows: 8,
              maxLength: Jobs.jobsLimits.posting,
              showCount: false,
              disabled: model.pending,
              onUpdate: (value) => Message.Typed({ field: 'posting', value }),
            }),
            Work.liveStatus(h, model.problem || (model.pending ? 'Adding job…' : '')),
            Work.submitButton(h, 'Add job', model.pending),
          ),
      ),
  })
  .pipe(Component.provide(ScreenModel.layers));
