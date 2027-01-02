import * as Screen from '@features/studio/model/resume-workbench-screen';
import * as Inline from '@features/studio/web/resume-inline';
import * as Parts from '@features/studio/web/resume-workbench-parts';
import * as SlopSans from '@features/studio/web/slop-sans';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { text } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import type * as Resume from '@repo/jobs/contract/resume';
import * as ResumeDocument from '@repo/jobs/contract/resume-document';
import * as ResumeFormat from '@repo/jobs/contract/resume-format';
import * as Grounding from '@repo/jobs/contract/resume-grounding';
import * as ResumeRoles from '@repo/jobs/contract/resume-roles';
import * as Skills from '@repo/jobs/contract/resume-skills';
import * as StudioQuery from '@repo/jobs/types/studio-query';
import * as Return from '@repo/jobs/ui/resume-return';
import { Array } from 'effect';
import { Mount } from 'effect/ui';
import type { Html } from 'effect/ui/html';

const { Message, Operation } = Screen;
type Message = Screen.Message;
type Model = Screen.Model;
const { jobDetail } = StudioQuery;

function postingTechnologies(job: typeof jobDetail.Type | null) {
  return (job?.fit?.technologies ?? []).map(({ key }) => key);
}

export function resumeEditor(
  h: Html.H<Message>,
  state: Model,
  resume: Resume.Resume,
  sources: ResumeDocument.ResumeSources,
  bankVersion: string,
  job: typeof jobDetail.Type | null,
  company: string,
) {
  const sections = ResumeDocument.resumeSections(resume.lines, sources);
  const postingKeys = postingTechnologies(job);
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
  const { lines, priority, restore, add } = Inline.inlineRows(h, state, resume, sources);
  const canEdit = !Inline.locked(h, state, resume);
  const hidden = resume.lines.filter(
    (line) =>
      line.part !== 'Learning' && !line.checking && !Grounding.groundedLine(line, grounding),
  ).length;
  const hiddenLabel = hidden === 1 ? '1 line is' : `${hidden} lines are`;
  const hiddenNotice =
    hidden > 0
      ? `${hiddenLabel} hidden because their facts changed. Write the resume again to use the current bank.`
      : '';
  const toolbar = () =>
    h.div.class('grid justify-items-start gap-4 border-b border-line pb-4').children(
      h.div.class('flex flex-wrap items-center gap-3').children(
        allEntries.length > 0 &&
          button(h, {
            variant: 'primary',
            onPress: Message.Export({ format: 'pdf', document: doc, company }),
          }).children('Download PDF'),
        button(h, { variant: 'secondary', onPress: Message.ToggleTools() })
          .attr('aria-expanded', state.tools ? 'true' : 'false')
          .children('Exports & versions'),
      ),
      state.tools &&
        h.div.class('grid w-full justify-items-start gap-4').children(
          allEntries.length > 0 && Parts.downloads(h, doc, company, true),
          SlopSans.SlopSansToggle(h, { props: {} }),
          button(h, {
            variant: 'ghost',
            disabled: !canEdit || state.draft !== null,
            onPress: Message.Perform({ operation: Operation.SaveVersion() }),
          }).children('Save version'),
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
          state.connected &&
            (!job || job.fit?.state === 'rated') &&
            button(h, {
              variant: 'outline',
              disabled: !canEdit || state.draft !== null,
              onPress: Message.Confirm({ kind: 'regenerate' }),
            }).children('Write entire resume again'),
          state.confirm === 'regenerate' &&
            h.div.class('flex flex-wrap items-center gap-4').children(
              text(h).children(
                'Replace all lines after the new resume passes checks? The current version will be saved.',
              ),
              button(h, {
                variant: 'ghost',
                onPress: Message.Confirm({ kind: '' }),
              }).children('Keep current resume'),
              button(h, {
                variant: 'secondary',
                disabled: !canEdit || state.draft !== null,
                onPress: Message.Perform({
                  operation: Operation.Write({
                    flagged: job ? PromptGuard.hasJobAlerts(job.job, job.fit ?? undefined) : false,
                  }),
                }),
              }).children('Confirm rewrite'),
            ),
        ),
    );
  return h.div
    .key('resume-editor')
    .onMount(
      Return.navigation({ id: resume.id, draft: state.draft }).pipe(
        Mount.map((event) =>
          'online' in event ? Message.Online({ value: event.online }) : Message.Restored(event),
        ),
      ),
    )
    .class('grid min-w-0 max-w-xl gap-5')
    .children(
      toolbar(),
      !state.online &&
        Alert.alert(h, { description: 'Offline. Your draft stays here until you reconnect.' }),
      resume.lineEdit &&
        (resume.lineEdit.reason
          ? Alert.alert(h, { variant: 'destructive', description: resume.lineEdit.reason })
          : Typography.muted(h)
              .attr('role', 'status')
              .children(
                'Checking your edit against its sources and Pangram. The confirmed resume stays available.',
              )),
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
        h.section.class('grid min-w-0 gap-4').children(
          Typography.h3(h).children(ResumeFormat.resumeHeadings.experience),
          Typography.muted(h).children(
            'Current roles first, then latest end date. Later starts come first for ties. Priority only affects order when both dates match.',
          ),
          sections.roles.map(({ role, entries }) => {
            const title = ResumeRoles.roleTitle(role);
            return h.section
              .key(role.id)
              .class('grid min-w-0 gap-3 border-t border-line pt-4')
              .children(
                h.div
                  .class('flex flex-wrap items-start justify-between gap-3')
                  .children(
                    h.div
                      .class('grid min-w-0 gap-1')
                      .children(
                        Typography.h4(h).children(title),
                        Typography.muted(h).children(ResumeRoles.roleDetail(role)),
                        Typography.muted(h).children(
                          entries.length === 1 ? '1 bullet' : `${entries.length} bullets`,
                        ),
                      ),
                    h.div
                      .class('grid gap-1')
                      .children(Typography.muted(h).children('Tie-break priority'), priority(role)),
                  ),
                Array.isReadonlyArrayNonEmpty(entries) && lines(entries, `Lines of ${title}`, role),
                add(role),
              );
          }),
        ),
      restore.length > 0 &&
        h.div
          .class('flex flex-wrap items-center gap-4')
          .children(Typography.muted(h).children('Omitted roles'), restore),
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
      Array.isReadonlyArrayEmpty(allEntries) &&
        text(h).children(
          'No line of this resume is supported by the bank now. Add facts and write it again.',
        ),
      !state.draft &&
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
