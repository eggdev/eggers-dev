import * as Studio from '@features/studio/gate';
import * as Screen from '@features/studio/model/job-screen';
import * as ApplicationsView from '@features/studio/web/applications';
import * as Panels from '@features/studio/web/job-panels';
import * as Work from '@features/studio/web/jobs';
import * as Resume from '@features/studio/web/resume-workbench';
import { button } from '@repo/design-system/ui/web/button';
import { field } from '@repo/design-system/ui/web/field';
import { heading as designHeading } from '@repo/design-system/ui/web/heading';
import { input } from '@repo/design-system/ui/web/input';
import { label as uiLabel } from '@repo/design-system/ui/web/label';
import { text as bodyText } from '@repo/design-system/ui/web/text';
import { textArea } from '@repo/design-system/ui/web/text-area';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Applications from '@repo/jobs/contract/applications';
import * as Boards from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Alerts from '@repo/jobs/contract/prompt-guard';
import type * as Query from '@repo/jobs/types/studio-query';
import { Array } from 'effect';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message, actions } = Screen;
type Msg = typeof Message.Type;
type Detail = typeof Query.jobDetail.Type;
type Action = typeof actions.Type;
const act = (action: Action) => Message.Action({ action });
const heading = (h: Html.H<Msg>, title: string) => designHeading(h, 2).children(title);
const panel = 'flex flex-col gap-3 border-t border-line pt-5';

function contactForm(
  h: Html.H<Msg>,
  job: Jobs.Job,
  contact: NonNullable<Extract<Msg, { _tag: 'EditContact' }>['contact']>,
  busy: boolean,
) {
  return h.form
    .class('flex flex-col gap-3')
    .on('submit', act(actions.SaveContact({ jobId: job.id, contact })), { preventDefault: true })
    .children(
      ...Screen.contactFields.map(({ field: name, label, type, max }) =>
        h.div.key(name).children(
          field(h, {
            htmlFor: h.id('contact', name),
            label,
            children: input(h)
              .attrs({ type, maxlength: String(max) })
              .value(contact[name])
              .on('input', ({ value }) => Message.ContactTyped({ field: name, value })),
          }),
        ),
      ),
      Work.selectField(
        h,
        'Contact type',
        contact.kind,
        Applications.contactKinds.map((value) => ({
          value,
          label: Applications.contactKindLabels[value],
        })),
        (value) => {
          const kind = Applications.contactKinds.find((item) => item === value);
          return kind ? Message.ContactKind({ kind }) : undefined;
        },
      ),
      textArea(h, {
        id: h.id('contact', 'notes'),
        label: 'Contact notes',
        value: contact.notes,
        maxLength: Applications.applicationLimits.contactNotes,
        showCount: false,
        onUpdate: (value) => Message.ContactTyped({ field: 'notes', value }),
      }),
      h.div
        .class('flex flex-wrap gap-2')
        .children(
          Work.submitButton(h, contact.id ? 'Save contact' : 'Add contact', busy),
          button(h, { variant: 'secondary', label: 'Cancel', onPress: Message.ContactCanceled() }),
        ),
    );
}

function contactRows(
  h: Html.H<Msg>,
  contacts: Detail['contacts'],
  busy: boolean,
  editable: boolean,
) {
  return h.div.attrs({ role: 'list' }).children(
    contacts.map((contact) =>
      h.div
        .key(contact.id)
        .attrs({ role: 'listitem' })
        .class('flex flex-col gap-2 border-b border-line py-3')
        .children(
          Typography.h3(h).children(contact.name),
          Typography.muted(h).children(
            `${Applications.contactKindLabels[contact.kind]} · ${contact.lastContactedAt.slice(0, 10) || 'Not contacted yet'}`,
          ),
          contact.email &&
            h.a
              .attr('href', `mailto:${encodeURIComponent(contact.email)}`)
              .class(Work.linkStyle)
              .children(contact.email),
          Work.safeLink(contact.profileUrl) &&
            h.a
              .attr('href', Work.safeLink(contact.profileUrl))
              .class(Work.linkStyle)
              .children('Open profile'),
          contact.notes &&
            h.div.class('whitespace-pre-wrap').children(bodyText(h).children(contact.notes)),
          editable &&
            h.div.class('flex flex-wrap gap-2').children(
              button(h, {
                variant: 'secondary',
                label: 'Edit contact',
                accessibleName: `Edit contact ${contact.name}`,
                disabled: busy,
                onPress: Message.EditContact({
                  contact: { ...contact, lastContactedAt: contact.lastContactedAt.slice(0, 10) },
                }),
              }),
              button(h, {
                variant: 'secondary',
                label: 'Contacted today',
                disabled: busy,
                onPress: act(actions.Contacted({ id: contact.id })),
              }),
              button(h, {
                variant: 'secondary',
                label: 'Remove contact',
                accessibleName: `Remove contact ${contact.name}`,
                disabled: busy,
                onPress: act(actions.RemoveContact({ id: contact.id })),
              }),
            ),
        ),
    ),
  );
}

const ownFields = [
  { field: 'title', label: 'Title', max: Jobs.jobsLimits.title },
  { field: 'company', label: 'Company', max: Jobs.jobsLimits.company },
  { field: 'place', label: 'Place', max: Jobs.jobsLimits.place },
  { field: 'url', label: 'Link to the posting', max: Jobs.jobsLimits.link },
] as const;

function posting(h: Html.H<Msg>, job: Jobs.Job) {
  return h.section.class(panel).children(
    heading(h, 'Posting'),
    job.source === 'pull'
      ? h.div
          .class('whitespace-pre-wrap')
          .children(
            bodyText(h).children(
              job.posting ||
                'The job board sent no text for this posting. Open the posting to read it.',
            ),
          )
      : h.div.class('flex flex-col gap-3').children(
          ownFields.map(({ field: name, label, max }) =>
            h.div
              .key(name)
              .children(
                Work.changeField(
                  h,
                  label,
                  job[name],
                  { type: 'text', maxlength: String(max) },
                  (value) =>
                    value === job[name]
                      ? undefined
                      : act(actions.EditJob({ id: job.id, field: name, value })),
                ),
              ),
          ),
          field(h, {
            htmlFor: h.id('posting', job.id),
            label: 'Posting text',
            children: textarea(h)
              .attrs({ rows: '10', maxlength: String(Jobs.jobsLimits.posting) })
              .value(job.posting)
              .on('change', ({ value }) =>
                act(actions.EditJob({ id: job.id, field: 'posting', value })),
              ),
          }),
        ),
  );
}

function jobHeaderDetails(
  h: Html.H<Msg>,
  detail: Detail,
  watches: ReadonlyArray<Jobs.WatchedCompany>,
  busy: boolean,
) {
  const { job, fit } = detail;
  const alerts = Alerts.allJobAlertsOf(job, fit ?? undefined);
  const board = Screen.watchBoard(job, watches);
  const url = Work.safeLink(job.url);
  const location = [job.place, job.workplace, job.department, job.pay, job.postedAt?.slice(0, 10)]
    .filter(Boolean)
    .join(' · ');
  const reading = job.readState === 'reading' ? 'Reading the posting from its job board…' : '';
  const readProblem =
    job.readProblem &&
    `The studio could not read this posting. ${Boards.problemSentences[job.readProblem]} Type its title and text below.`;
  return h.section.class('flex flex-col gap-2').children(
    heading(h, job.title.trim() || 'Untitled job'),
    location && Typography.muted(h).children(location),
    !job.listed &&
      Typography.muted(h).children('Its posting is no longer listed on the job board.'),
    Work.liveStatus(h, reading || readProblem || ''),
    h.div.class('flex flex-wrap items-end gap-3').children(
      Work.stagePicker(
        h,
        'Stage',
        job.stage,
        (stage) => act(actions.Stage({ id: job.id, stage })),
        busy,
      ),
      url && h.a.attr('href', url).class(Work.linkStyle).children('Open the posting'),
      board &&
        button(h, {
          variant: 'secondary',
          label: 'Watch company',
          disabled: busy,
          onPress: act(actions.Watch({ name: job.company, boardUrl: board })),
        }),
    ),
    Array.isReadonlyArrayNonEmpty(alerts) &&
      h.aside.class('flex flex-col gap-2 border-s-2 border-line ps-3').children(
        Typography.h3(h).children('Prompt-injection alert'),
        alerts.map((alert, index) => bodyText(h).key(String(index)).children(alert.reason)),
      ),
  );
}

export const JobScreen = Html.component(Screen.definition)
  .make({
    ...Screen.logic,
    view: (h, state) => {
      const data = state.id === h.props.jobId ? state.data : null;
      const problem = state.id === h.props.jobId ? state.problem : '';
      const job = data?.job;
      const busy = state.pending > 0;
      const otherCompanyContacts = data
        ? data.companyContacts.filter((c) => !data.contacts.some((own) => own.id === c.id))
        : [];
      return h.main.class('workspace-collection').children(
        h.header
          .class('workspace-header')
          .children(
            h.a.attr('href', Studio.studioPaths.jobs).class(Work.linkStyle).children('Jobs'),
            Typography.h1(h).children(job?.company.trim() || 'Job'),
          ),
        Work.liveStatus(h, problem || state.status),
        problem &&
          button(h, {
            variant: 'secondary',
            label: 'Try again',
            onPress: Message.Retried(),
            className: 'self-start',
          }),
        !data && !problem && Work.listSkeleton(h),
        data &&
          h.div
            .key('job-detail')
            .class('flex w-full max-w-xl flex-col gap-6')
            .children(
              jobHeaderDetails(h, data, state.watches, busy),
              Panels.fitPanel(
                h,
                data,
                { ...state.bank, technologies: state.technologies },
                state.connected,
                busy,
              ),
              Resume.ResumeWorkbench(h, {
                key: data.job.id,
                props: {
                  resumeId: data.job.id,
                  jobTitle: data.job.title,
                  company: data.job.company,
                  heading: 'Tailored resume',
                  pulseVersion: h.props.pulseVersion,
                  initialJob: data,
                  modelConnected: state.connected,
                },
              }),
              Panels.prepPanel(
                h,
                data,
                { ...state.bank, technologies: state.technologies },
                state.connected,
                state.now,
                state.copiedNote,
                busy,
              ),
              ApplicationsView.applicationPanel(h, data, state.now, busy, {
                date: (name, value) =>
                  act(actions.ApplicationDate({ id: data.job.id, field: name, value })),
                via: (appliedVia) =>
                  act(actions.ApplicationMethod({ id: data.job.id, appliedVia })),
                followUp: act(actions.FollowUp({ id: data.job.id })),
                checkGuide: act(
                  actions.Guide({
                    company: data.job.company,
                    jobUrl: Work.safeLink(data.job.url) ?? '',
                  }),
                ),
              }),
              h.section.class(panel).children(
                heading(h, 'Contacts'),
                contactRows(h, data.contacts, busy, true),
                state.contact
                  ? contactForm(h, data.job, state.contact, busy)
                  : button(h, {
                      variant: 'secondary',
                      label: 'Add a contact',
                      className: 'self-start',
                      onPress: Message.EditContact({ contact: null }),
                    }),
                Array.isReadonlyArrayNonEmpty(otherCompanyContacts) &&
                  h.details.children(
                    h.summary.class('min-h-11 cursor-pointer py-3').children('Company contacts'),
                    contactRows(h, otherCompanyContacts, busy, false),
                  ),
              ),
              h.section.class(panel).children(
                heading(h, 'Notes'),
                h.div.class(Work.fieldLayout).children(
                  h.div
                    .class('sr-only')
                    .children(
                      uiLabel(h, { htmlFor: h.id('notes', data.job.id) }).children('Notes'),
                    ),
                  textarea(h)
                    .id(h.id('notes', data.job.id))
                    .attrs({ rows: '4', maxlength: String(Applications.applicationLimits.notes) })
                    .value(data.job.notes ?? '')
                    .on('change', ({ value }) =>
                      act(actions.ApplicationDate({ id: data.job.id, field: 'notes', value })),
                    ),
                ),
              ),
              posting(h, data.job),
              h.section.class(panel).children(
                state.confirmDelete
                  ? h.div.class('flex flex-col gap-2').children(
                      bodyText(h).children('Delete this job? A later pull will not add it again.'),
                      h.div.class('flex flex-wrap gap-2').children(
                        button(h, {
                          variant: 'destructive',
                          label: 'Delete',
                          disabled: busy,
                          onPress: act(actions.Delete({ id: data.job.id })),
                        }),
                        button(h, {
                          variant: 'secondary',
                          label: 'Cancel',
                          onPress: Message.ConfirmDelete({ open: false }),
                        }),
                      ),
                    )
                  : button(h, {
                      variant: 'secondary',
                      label: 'Delete job',
                      className: 'self-start',
                      onPress: Message.ConfirmDelete({ open: true }),
                    }),
              ),
            ),
      );
    },
  })
  .pipe(Component.provide(Screen.layers));
