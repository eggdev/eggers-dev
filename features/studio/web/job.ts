import * as Studio from '@features/studio/gate';
import * as Screen from '@features/studio/model/job-screen';
import * as ApplicationsView from '@features/studio/web/applications';
import * as Panels from '@features/studio/web/job-panels';
import * as Work from '@features/studio/web/jobs';
import * as Resume from '@features/studio/web/resume-workbench';
import * as SelectField from '@features/studio/web/select-field';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { collapsible } from '@repo/design-system/ui/web/collapsible';
import { field } from '@repo/design-system/ui/web/field';
import { heading as designHeading } from '@repo/design-system/ui/web/heading';
import { input } from '@repo/design-system/ui/web/input';
import { label as uiLabel } from '@repo/design-system/ui/web/label';
import { text as bodyText } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import * as Applications from '@repo/jobs/contract/applications';
import * as Boards from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Alerts from '@repo/jobs/contract/prompt-guard';
import * as SearchLinks from '@repo/jobs/contract/search-links';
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
      SelectField.selectField(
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
      field(h, {
        htmlFor: h.id('contact', 'notes'),
        label: 'Contact notes',
        children: textarea(h)
          .attrs({ rows: '3', maxlength: String(Applications.applicationLimits.contactNotes) })
          .value(contact.notes)
          .on('input', ({ value }) => Message.ContactTyped({ field: 'notes', value })),
      }),
      h.div
        .class('flex flex-wrap gap-2')
        .children(
          Work.submitButton(h, contact.id ? 'Save contact' : 'Add contact', busy, 'secondary'),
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
          h.div
            .class('flex flex-wrap gap-2')
            .children(
              Typography.muted(h).children(Applications.contactKindLabels[contact.kind]),
              Typography.muted(h).children(
                contact.lastContactedAt.slice(0, 10) || 'Not contacted yet',
              ),
            ),
          contact.email &&
            h.a
              .attr('href', `mailto:${encodeURIComponent(contact.email).replaceAll('%40', '@')}`)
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
] satisfies ReadonlyArray<{
  readonly field: Extract<Action, { _tag: 'EditJob' }>['field'];
  readonly label: string;
  readonly max: number;
}>;

function posting(h: Html.H<Msg>, job: Jobs.Job, status: string) {
  const hint =
    job.readProblem && job.source !== 'pull' ? 'Enter the job title and posting text below.' : '';
  return h.section.class(panel).children(
    heading(h, 'Posting'),
    Work.liveStatus(h, status || hint, true),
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
  status: string,
) {
  const { job, fit } = detail;
  const alerts = Alerts.allJobAlertsOf(job, fit ?? undefined);
  const board = Screen.watchBoard(job, watches);
  const url = Work.safeLink(job.url);
  const location = [
    job.company,
    job.place,
    job.workplace,
    job.department,
    job.pay,
    job.postedAt?.slice(0, 10),
  ];
  const reading = job.readState === 'reading' ? 'Reading the posting from its job board…' : '';
  const warning =
    job.readProblem === 'unreadable'
      ? 'Studio could not read this posting.'
      : job.readProblem && Boards.problemSentences[job.readProblem];
  return h.section.class('flex flex-col gap-2').children(
    h.div
      .class('flex flex-wrap gap-x-3 gap-y-1')
      .children(
        location.map(
          (item, index) => item && Typography.muted(h).key(String(index)).children(item),
        ),
      ),
    !job.listed &&
      Typography.muted(h).children('Its posting is no longer listed on the job board.'),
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
    // A linked posting can show both a warning and a save confirmation.
    h.div
      .class(
        'flex flex-wrap content-start gap-x-3',
        job.source === 'link' ? 'min-h-11 @lg:min-h-6' : 'min-h-6',
      )
      .children(
        warning &&
          h.div.attr('role', 'alert').class('text-caption text-error-fg').children(warning),
        Work.liveStatus(h, status || reading),
      ),
    Array.isReadonlyArrayNonEmpty(alerts) &&
      Alert.alert(h, {
        title: 'Suspicious instructions found',
        description: alerts.map(({ reason }) => reason).join(' '),
      }),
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
      const warmPathLinks = data ? SearchLinks.warmPathLinksOf(data.job) : [];
      return Workspace.collection(h, {
        title: job?.title.trim() || 'Job',
        back: h.a.attr('href', Studio.studioPaths.jobs).class(Work.linkStyle).children('Jobs'),
        children: [
          problem && Alert.alert(h, { variant: 'destructive', description: problem }),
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
              .class('@container flex w-full min-w-0 flex-col gap-6')
              .children(
                jobHeaderDetails(h, data, state.watches, busy, state.status.job),
                Panels.fitPanel(
                  h,
                  data,
                  { ...state.bank, technologies: state.technologies },
                  state.connected,
                  busy,
                  state.status.fit,
                ),
                Resume.ResumeWorkbench(h, {
                  key: data.job.id,
                  props: {
                    resumeId: data.job.id,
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
                  state.status.prep,
                ),
                ApplicationsView.applicationPanel(h, data, state.now, busy, {
                  status: state.status.application,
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
                  Work.liveStatus(h, state.status.contacts, true),
                  warmPathLinks.length > 0 &&
                    h.div.class('flex flex-col gap-1.5 pt-1').children(
                      Typography.muted(h).children('Ask for a warm intro before applying'),
                      h.div
                        .attrs({ role: 'list', 'aria-label': 'Warm-path search links' })
                        .class('flex flex-wrap gap-x-4 gap-y-2')
                        .children(
                          warmPathLinks.map((link) =>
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
                  Array.isReadonlyArrayNonEmpty(otherCompanyContacts) &&
                    collapsible(h, {
                      key: 'company-contacts',
                      view: ({ root, trigger, content }) =>
                        root().children(
                          trigger()
                            .class('min-h-11 text-accent-text underline underline-offset-4')
                            .children('Company contacts'),
                          content().children(contactRows(h, otherCompanyContacts, busy, false)),
                        ),
                    }),
                ),
                h.section.class(panel).children(
                  heading(h, 'Notes'),
                  Work.liveStatus(h, state.status.notes, true),
                  h.div.class(SelectField.fieldLayout).children(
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
                posting(h, data.job, state.status.posting),
                h.section.class(panel).children(
                  Work.liveStatus(h, state.status.delete, true),
                  state.confirmDelete
                    ? h.div.class('flex flex-col gap-2').children(
                        bodyText(h).children(
                          'Delete this job? A later pull will not add it again.',
                        ),
                        h.div.class('flex flex-wrap gap-2').children(
                          button(h, {
                            variant: 'destructive',
                            label: 'Delete job',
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
        ],
      });
    },
  })
  .pipe(Component.provide(Screen.layers));
