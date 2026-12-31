import * as StudioGate from '@features/studio/gate';
import * as Evidence from '@features/studio/model/job-evidence';
import * as Screen from '@features/studio/model/resume-workbench-screen';
import * as Parts from '@features/studio/web/resume-workbench-parts';
import * as SlopSans from '@features/studio/web/slop-sans';
import * as Tree from '@repo/bank/contract/tree';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { field as dsField } from '@repo/design-system/ui/web/field';
import { heading } from '@repo/design-system/ui/web/heading';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import type { FitProblem } from '@repo/jobs/contract/problems';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as Resume from '@repo/jobs/contract/resume';
import * as Claims from '@repo/jobs/contract/resume-claims';
import * as ResumeDocument from '@repo/jobs/contract/resume-document';
import * as ResumeFormat from '@repo/jobs/contract/resume-format';
import * as Grounding from '@repo/jobs/contract/resume-grounding';
import * as Publication from '@repo/jobs/contract/resume-publication';
import * as ResumeRoles from '@repo/jobs/contract/resume-roles';
import * as Skills from '@repo/jobs/contract/resume-skills';
import * as StudioQuery from '@repo/jobs/types/studio-query';
import { Array, Option } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message, Operation, ChangeResume } = Screen;
type Message = Screen.Message;
type Model = Screen.Model;
const { jobDetail } = StudioQuery;

function resumeEditor(
  h: Html.H<Message>,
  state: Model,
  resume: Resume.Resume,
  sources: ResumeDocument.ResumeSources,
  bankVersion: string,
  job: typeof jobDetail.Type | null,
  company: string,
) {
  const sections = ResumeDocument.resumeSections(resume.lines, sources);
  const postingKeys = (job?.fit?.technologies ?? []).map(({ key }) => key);
  const skills = Skills.skillsOf(sections, sources, postingKeys);
  const doc = ResumeDocument.resumeDocumentOf(
    sources.profile,
    sections,
    skills,
    sources.credentials,
  );
  const grounding = ResumeDocument.groundingFrom(sources);
  const allEntries = [
    ...sections.summary,
    ...sections.roles.flatMap(({ entries }) => entries),
    ...sections.projects.flatMap(({ entries }) => entries),
  ];
  const numbers = new Map(allEntries.map(({ index }, at) => [index, at + 1]));
  const facts = new Map(state.bank.facts.map((fact) => [fact.id, fact]));
  const canEdit = resume.state !== 'writing';
  const lines = (entries: ReadonlyArray<ResumeDocument.ResumeEntry>, listLabel: string) =>
    h.div
      .attrs({ role: 'list', 'aria-label': listLabel })
      .class('grid gap-4')
      .children(
        entries.map(({ index, line }) => {
          const id = `resume-line-${index}`;
          const draft = state.drafts[index];
          const current = draft?.original === line.text ? draft : undefined;
          const shown = current?.text ?? line.text;
          const problem = current
            ? Claims.claimProblem(shown, grounding.sourcesOf(line) ?? [])
            : undefined;
          const open = state.facts.includes(index);
          return h.div
            .key(String(index))
            .attr('role', 'listitem')
            .class('grid justify-items-start gap-2')
            .children(
              canEdit
                ? h.div
                    .attr('data-outward-copy', 'true')
                    .class('w-full')
                    .children(
                      dsField(h, {
                        label: `${line.part} ${numbers.get(index) ?? ''}`.trim(),
                        htmlFor: id,
                        ...(problem ? { error: problem } : {}),
                        children: textarea(h)
                          .attrs({ maxlength: String(Resume.resumeLimits.line) })
                          .value(shown)
                          .on('input', ({ value }) =>
                            Message.Edited({ index, text: value, original: line.text }),
                          )
                          .on(
                            'blur',
                            () =>
                              current &&
                              Message.Commit({
                                index,
                                original: line.text,
                                revision: current.revision,
                              }),
                          ),
                      }),
                    )
                : h.div.attr('data-outward-copy', 'true').children(text(h).children(line.text)),
              line.refused &&
                Typography.muted(h).children(
                  `The check refused “${line.refused.text}”: ${line.refused.reason} This line is your fact as you wrote it.`,
                ),
              button(h, { variant: 'ghost', size: 'sm', onPress: Message.ToggledFacts({ index }) })
                .attr('aria-expanded', open ? 'true' : 'false')
                .children(open ? 'Hide facts behind this line' : 'Facts behind this line'),
              open &&
                h.div
                  .attrs({ role: 'group', 'aria-label': 'Facts behind this line' })
                  .class('grid gap-2 pl-3')
                  .children(
                    line.part === 'Summary' &&
                      Typography.muted(h).children(
                        Array.isReadonlyArrayNonEmpty(line.factIds)
                          ? 'Your profile headline, pitch, and Work style summary, plus cited facts.'
                          : 'Your profile headline, pitch, and Work style summary.',
                      ),
                    line.factIds.flatMap((factId) => {
                      const fact = facts.get(factId);
                      return fact
                        ? [
                            h.div
                              .key(fact.id)
                              .class('grid justify-items-start gap-1 py-1')
                              .children(
                                text(h).children(fact.text),
                                button(h, {
                                  element: h.a.attr(
                                    'href',
                                    StudioGate.studioPaths.project(fact.projectId),
                                  ),
                                  variant: 'ghost',
                                  size: 'sm',
                                }).children('Open fact in bank'),
                              ),
                          ]
                        : [];
                    }),
                  ),
            );
        }),
      );

  const hidden = resume.lines.filter(
    (line) =>
      line.part !== 'Learning' && !line.checking && !Grounding.groundedLine(line, grounding),
  ).length;
  const hiddenLabel = hidden === 1 ? '1 line is' : `${hidden} lines are`;
  const hiddenNotice =
    hidden > 0
      ? `${hiddenLabel} hidden because their facts changed. Write the resume again to use the current bank.`
      : '';
  return h.div
    .key('resume-editor')
    .class('grid gap-5')
    .children(
      SlopSans.SlopSansToggle(h, { props: {} }),
      Typography.muted(h).attr('role', 'status').children(hiddenNotice),
      h.div
        .class('grid gap-1')
        .children(
          doc.name && h.div.class('font-semibold').children(doc.name),
          Array.isReadonlyArrayNonEmpty(doc.contact) &&
            h.div
              .class('flex flex-wrap gap-x-3 gap-y-1 text-caption text-fg-muted')
              .children(
                doc.contact.map((item, index) => h.span.key(`${index}-${item}`).children(item)),
              ),
        ),
      Array.isReadonlyArrayNonEmpty(sections.summary) &&
        h.section
          .class('grid gap-2')
          .children(
            Typography.h3(h).children(ResumeFormat.resumeHeadings.summary),
            lines(sections.summary, 'Lines of the summary'),
          ),
      Array.isReadonlyArrayNonEmpty(sections.roles) &&
        h.section.class('grid gap-3').children(
          Typography.h3(h).children(ResumeFormat.resumeHeadings.experience),
          sections.roles.map(({ role, entries }) => {
            const title = ResumeRoles.roleTitle(role);
            return h.section
              .key(role.id)
              .class('grid gap-2')
              .children(
                Typography.h4(h).children(title),
                Typography.muted(h).children(ResumeRoles.roleDetail(role)),
                Array.isReadonlyArrayNonEmpty(entries) && lines(entries, `Lines of ${title}`),
              );
          }),
        ),
      Array.isReadonlyArrayNonEmpty(sections.projects) &&
        h.section.class('grid gap-3').children(
          Typography.h3(h).children(ResumeFormat.resumeHeadings.projects),
          sections.projects.map((project) =>
            h.section
              .key(project.key)
              .class('grid gap-2')
              .children(
                Typography.h4(h).children(project.name),
                Typography.muted(h).children(project.detail),
                Array.isReadonlyArrayNonEmpty(project.entries) &&
                  lines(project.entries, `Lines of ${project.name}`),
              ),
          ),
        ),
      Parts.documentCredentials(h, doc),
      h.div
        .attrs({ role: 'status', 'aria-live': 'polite' })
        .children(
          resume.lines.flatMap((line, index) =>
            line.checking
              ? [
                  Typography.muted(h)
                    .key(String(index))
                    .children(`Checking “${line.text}” against its facts…`),
                ]
              : [],
          ),
        ),
      Array.isReadonlyArrayEmpty(allEntries)
        ? text(h).children(
            'No line of this resume is supported by the bank now. Add facts and write it again.',
          )
        : h.div.class('grid justify-items-start gap-2').children(
            Parts.downloads(h, doc, company),
            button(h, {
              variant: 'ghost',
              size: 'sm',
              disabled: !canEdit || h.isRunning(ChangeResume),
              onPress: Message.Perform({ operation: Operation.SaveVersion() }),
            }).children('Save version'),
          ),
      resume.snapshots &&
        Array.isReadonlyArrayNonEmpty(resume.snapshots) &&
        Parts.snapshots(
          h,
          resume.snapshots,
          sources,
          postingKeys,
          company,
          state.versions,
          state.version,
        ),
      canEdit &&
        job?.fit?.state === 'rated' &&
        Parts.tailoredChecks(
          h,
          resume,
          job.fit,
          sources,
          sections,
          skills,
          bankVersion,
          state.showAllPoints,
          state.showAllKeywords,
        ),
    );
}

function writeLabel(general: boolean, exists: boolean, flagged: boolean) {
  if (flagged) {
    return exists ? 'Write resume around it again' : 'Write resume around it';
  }
  if (exists) {
    return 'Write resume again';
  }
  return general ? 'Write general resume' : 'Write resume';
}

function resumeStatus(
  general: boolean,
  writing: boolean,
  connected: boolean,
  retained: boolean,
  rated: boolean,
  flagged: boolean,
  exists: boolean,
) {
  if (!connected) {
    return 'Resumes need the studio model, which is not connected.';
  }
  if (writing) {
    const retry = 'If nothing changes within five minutes, write it again.';
    return general
      ? retry
      : `Writing your resume…${retained ? ' The last one stays below until the new one is ready.' : ''} ${retry}`;
  }
  if (general) {
    return '';
  }
  if (flagged && rated && !exists) {
    return 'Auto-resume is disabled for this flagged listing. Choose “Write resume around it” to draft a factual resume while ignoring suspicious instructions in the posting.';
  }
  if (!rated && !retained) {
    return flagged
      ? 'Rate this job first. Auto-resume stays disabled for flagged listings.'
      : 'Rate this job before writing a resume. Saving a rated job writes its resume by itself.';
  }
  return '';
}

function problemText(
  general: boolean,
  problem: Exclude<FitProblem, ''>,
  retained: boolean,
  flagged: boolean,
) {
  const detail =
    flagged && problem === 'refused'
      ? 'Automatic resume generation is blocked because this listing contains suspicious instructions.'
      : Evidence.fitProblemText(problem);
  return general
    ? detail
    : `The studio could not write this resume. ${detail}${retained ? ' The last resume stays below.' : ''}`;
}

function workbenchViewState(
  model: Model,
  props: typeof Screen.definition.props.Type,
  profile: Parameters<typeof Screen.sourcesOf>[2],
) {
  const general = props.resumeId === Resume.generalResumeId;
  const fallback = props.initialJob
    ? { id: props.resumeId, resume: props.initialJob.resume, job: props.initialJob }
    : null;
  const read = model.read?.id === props.resumeId ? model.read : fallback;
  const { resume, job } = read ?? { resume: null, job: null };
  const publicSources = Publication.publicResumeSourcesOf(model.bank, profile);
  const rated = job?.fit?.state === 'rated';
  const flagged = job ? PromptGuard.hasJobAlerts(job.job, job.fit ?? undefined) : false;
  return {
    general,
    read,
    resume,
    job,
    connected: props.modelConnected ?? model.connected,
    publicSources,
    rated,
    flagged,
    sources: Screen.sourcesOf(props.resumeId, model.bank, profile),
    retained: Boolean(resume && Array.isReadonlyArrayNonEmpty(resume.lines)),
    company: props.company ?? job?.job.company ?? '',
  };
}

function actionRow(
  h: Html.H<Message>,
  general: boolean,
  resume: Resume.Resume | null,
  writable: boolean,
  downloadable: boolean,
  flagged: boolean,
) {
  return h.div.class('flex flex-wrap items-center gap-3').children(
    writable &&
      button(h, {
        variant: 'primary',
        size: 'sm',
        disabled: h.isRunning(ChangeResume),
        onPress: Message.Perform({ operation: Operation.Write({ flagged }) }),
      }).children(writeLabel(general, Boolean(resume), flagged)),
    downloadable &&
      h.a
        .attrs({ href: '/resume.pdf', target: '_blank', rel: 'noopener' })
        .class('text-label underline underline-offset-4')
        .children('Open public PDF'),
  );
}

function writingControls(
  h: Html.H<Message>,
  model: Model,
  state: ReturnType<typeof workbenchViewState>,
  writing: boolean,
) {
  const { general, read, resume, publicSources, retained, rated, flagged } = state;
  const problem = resume?.state === 'failed' && resume.problem;
  const downloadable = Boolean(
    general && Publication.publicResumeSectionsOf(resume ?? undefined, publicSources),
  );
  const writable = Boolean(read && state.connected && (general || rated));
  const generalStatus =
    general && read ? Screen.generalResumeStatus(resume ?? undefined, publicSources) : '';
  const statusText = resumeStatus(
    general,
    writing,
    state.connected,
    retained,
    rated,
    flagged,
    Boolean(resume),
  );
  const hasRefused = Boolean(general && resume?.lines.some((line) => line.refused));
  return h.div
    .key('resume-controls')
    .class('flex flex-col gap-2')
    .children(
      actionRow(h, general, resume, writable, downloadable, flagged),
      h.div
        .attrs({ role: 'status', 'aria-live': 'polite' })
        .class(retained ? 'flex min-h-12 flex-col gap-1' : 'flex min-h-6 flex-col gap-1')
        .children(
          generalStatus && Typography.muted(h).children(generalStatus),
          statusText && Typography.muted(h).children(statusText),
        ),
      problem &&
        Alert.alert(h, {
          variant: 'destructive',
          size: 'sm',
          description: problemText(general, problem, retained, flagged),
        }),
      hasRefused &&
        Typography.muted(h).children(
          'Refused lines stay off the public PDF until you edit or rewrite them.',
        ),
      model.actionError &&
        Alert.alert(h, { variant: 'destructive', size: 'sm', description: model.actionError }),
    );
}

function resumeSkeleton<M>(h: Html.H<M>, key: string, label: string) {
  return h.div
    .key(key)
    .attrs({ role: 'status', 'aria-label': label })
    .class('grid gap-4')
    .children(
      skeleton(h, { height: 9, width: '35%' }),
      skeleton(h, { height: 20 }),
      skeleton(h, { height: 20 }),
      skeleton(h, { height: 20 }),
    );
}

export const ResumeWorkbench = Html.component(Screen.definition)
  .make({
    ...Screen.logic,
    view: (h, model) => {
      const profile = Option.getOrUndefined(AsyncResult.value(h.queries.profile));
      const state = workbenchViewState(model, h.props, profile);
      const { general, read, resume, retained, sources, job, company } = state;
      const { roles, projects, facts, technologies } = model.bank;
      const isWriting = resume?.state === 'writing' || model.writingPhase !== 'idle';
      const heightClass = !general && (isWriting || retained) ? 'min-h-dvh' : 'min-h-48';
      const sectionClass = general
        ? `grid ${heightClass} content-start gap-4`
        : `grid ${heightClass} content-start gap-4 border-t border-line pt-5`;
      return h.section.class(sectionClass).children(
        !general && heading(h, 2).children(h.props.heading ?? 'Resume'),
        model.readError &&
          h.div.class('grid justify-items-start gap-2').children(
            Alert.alert(h, {
              variant: 'destructive',
              size: 'sm',
              description: model.readError,
            }),
            button(h, { variant: 'ghost', size: 'sm', onPress: Message.Retry() }).children(
              'Retry resume',
            ),
          ),
        !model.readError &&
          (read
            ? writingControls(h, model, state, isWriting)
            : resumeSkeleton(h, 'resume-skeleton', 'Loading resume')),
        !model.readError &&
          read &&
          !retained &&
          isWriting &&
          resumeSkeleton(h, 'resume-writing-skeleton', 'Writing resume'),
        resume &&
          retained &&
          resumeEditor(
            h,
            model,
            resume,
            sources,
            Tree.bankVersionOf(roles, projects, facts, technologies),
            job,
            company,
          ),
        Typography.muted(h)
          .attrs({ role: 'status', 'aria-live': 'polite' })
          .children(model.exportStatus),
      );
    },
  })
  .pipe(Component.provide(ChangeResume.layer));
