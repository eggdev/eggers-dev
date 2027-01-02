import * as StudioGate from '@features/studio/gate';
import * as Coverage from '@features/studio/model/resume-coverage';
import * as Screen from '@features/studio/model/resume-workbench-screen';
import { button } from '@repo/design-system/ui/web/button';
import { text } from '@repo/design-system/ui/web/text';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as Resume from '@repo/jobs/contract/resume';
import * as ResumeDocument from '@repo/jobs/contract/resume-document';
import * as ResumeFormat from '@repo/jobs/contract/resume-format';
import type * as Skills from '@repo/jobs/contract/resume-skills';
import * as Snapshots from '@repo/jobs/contract/resume-snapshots';
import type * as StudioQuery from '@repo/jobs/types/studio-query';
import { Array } from 'effect';
import type { Html } from 'effect/ui/html';

const { Message, Operation, ChangeResume } = Screen;
type Message = Screen.Message;
const pointsCap = 8;
const keywordsCap = 10;

const formatLabels: globalThis.Record<typeof Screen.exportFormat.Type, string> = {
  text: 'Download text',
  pdf: 'Download PDF',
  docx: 'Download DOCX',
  md: 'Download Markdown',
  clipboard: 'Copy text',
};
const pointStates: globalThis.Record<Coverage.PointState, string> = {
  checked: 'Checked',
  open: 'No line yet',
  adjacent: 'Adjacent',
  unbacked: 'No fact backs this yet',
};
const pointKinds = { required: 'Required', preferred: 'Preferred', duty: 'Responsibility' };
const snapshotReasons = { applied: 'Applied', manual: 'Saved', rewrite: 'Before rewrite' };

export function exportControls(
  h: Html.H<Message>,
  doc: ResumeDocument.ResumeDocument,
  company: string,
  downloadable: boolean,
  open: boolean,
) {
  return h.div.class('flex flex-wrap items-center gap-3').children(
    downloadable &&
      button(h, {
        variant: 'primary',
        onPress: Message.Export({ format: 'pdf', document: doc, company }),
      }).children('Download PDF'),
    button(h, { variant: 'secondary', onPress: Message.ToggleTools() })
      .attr('aria-expanded', open ? 'true' : 'false')
      .children('Exports & versions'),
  );
}

export function downloads(
  h: Html.H<Message>,
  document: ResumeDocument.ResumeDocument,
  company: string,
  secondaryOnly = false,
) {
  return h.div.class('flex flex-wrap gap-2').children(
    Screen.exportFormat.literals
      .filter((format) => !secondaryOnly || format !== 'pdf')
      .map((format) =>
        button(h, {
          variant: 'ghost',
          size: 'sm',
          onPress: Message.Export({ format, document, company }),
        })
          .key(format)
          .children(formatLabels[format]),
      ),
  );
}

function addEvidence(
  h: Html.H<Message>,
  index: number,
  expectedUpdatedAt: string,
  offer: {
    readonly factId: string;
    readonly number: number;
    readonly text: string;
  },
) {
  return h.div.class('grid justify-items-start gap-1').children(
    Typography.muted(h).children(`Fact ${offer.number}: ${offer.text}`),
    button(h, {
      variant: 'ghost',
      size: 'sm',
      disabled: h.isRunning(ChangeResume),
      onPress: Message.Perform({
        operation: Operation.EditLine({
          index,
          expectedUpdatedAt,
          text: offer.text,
          factIds: [offer.factId],
        }),
      }),
    }).children(`Add line from Fact ${offer.number}`),
  );
}

export function tailoredChecks(
  h: Html.H<Message>,
  resume: Resume.Resume,
  fit: NonNullable<typeof StudioQuery.jobDetail.Type.fit>,
  sources: ResumeDocument.ResumeSources,
  sections: ResumeDocument.ResumeSections,
  skills: ReturnType<typeof Skills.skillsOf>,
  bankVersion: string,
  showAllPoints = false,
  showAllKeywords = false,
) {
  const stale = fit.bankVersion !== bankVersion;
  const points = Coverage.pointCoverageOf(fit, sections, sources.tree, stale);
  const coverage = Coverage.coverageOf(fit, sections, skills, sources.tree);
  const visiblePoints = showAllPoints ? points.items : points.items.slice(0, pointsCap);
  const visibleKeywords = showAllKeywords ? coverage.items : coverage.items.slice(0, keywordsCap);
  return [
    Array.isReadonlyArrayNonEmpty(points.items) &&
      h.section.class('grid gap-3 border-t border-line pt-4').children(
        Typography.h3(h).children('Posting requirements'),
        text(h).children(Coverage.pointSummaryOf(points)),
        stale &&
          Typography.muted(h).children(
            'Your bank changed since this rating. Rate again before relying on posting requirements.',
          ),
        h.div
          .attrs({ role: 'list', 'aria-label': 'Posting requirements' })
          .class('grid')
          .children(
            visiblePoints.map((item) =>
              h.div
                .key(item.key)
                .attrs({
                  role: 'listitem',
                  'aria-label': `${item.text}: ${pointStates[item.state]}`,
                })
                .class('grid gap-1 border-b border-line py-3 last:border-b-0')
                .children(
                  text(h).children(`${pointStates[item.state]}: ${item.text}`),
                  Typography.muted(h).children(pointKinds[item.kind]),
                  item.answers.map((answer) =>
                    h.div.key(String(answer.index)).children(
                      text(h).children(`“${answer.text}”`),
                      answer.facts.map((fact) =>
                        text(h).key(fact.factId).children(`Fact ${fact.number}: ${fact.text}`),
                      ),
                    ),
                  ),
                  item.offer &&
                    Resume.canAddBullet(resume.lines) &&
                    addEvidence(h, resume.lines.length, resume.updatedAt, item.offer),
                  (item.state === 'adjacent' || item.state === 'unbacked') &&
                    h.a
                      .attr(
                        'href',
                        item.projectId
                          ? StudioGate.studioPaths.project(item.projectId)
                          : StudioGate.studioPaths.bank,
                      )
                      .class('text-label underline underline-offset-4')
                      .children('Add a fact in your bank'),
                ),
            ),
          ),
        points.items.length > pointsCap &&
          button(h, {
            variant: 'ghost',
            size: 'sm',
            className: 'justify-self-start',
            onPress: Message.ToggledAllPoints(),
          }).children(
            showAllPoints
              ? 'Show fewer requirements'
              : `Show all ${points.items.length} requirements`,
          ),
      ),
    Array.isReadonlyArrayNonEmpty(coverage.items) &&
      h.section.class('grid gap-2 border-t border-line pt-4').children(
        Typography.h3(h).children(`Keyword coverage: ${Math.round(coverage.score * 100)}%`),
        h.div
          .attrs({ role: 'list', 'aria-label': 'Keywords of the posting' })
          .class('grid')
          .children(
            visibleKeywords.map((item) =>
              h.div
                .key(item.key)
                .attr('role', 'listitem')
                .class('border-b border-line py-2 last:border-b-0')
                .children(
                  text(h).children(`${item.label}: ${item.status}`),
                  item.offer &&
                    Resume.canAddBullet(resume.lines) &&
                    addEvidence(h, resume.lines.length, resume.updatedAt, item.offer),
                ),
            ),
          ),
        coverage.items.length > keywordsCap &&
          button(h, {
            variant: 'ghost',
            size: 'sm',
            className: 'justify-self-start',
            onPress: Message.ToggledAllKeywords(),
          }).children(
            showAllKeywords ? 'Show fewer keywords' : `Show all ${coverage.items.length} keywords`,
          ),
      ),
  ];
}

export function documentCredentials(h: Html.H<Message>, document: ResumeDocument.ResumeDocument) {
  return [
    Array.isReadonlyArrayNonEmpty(document.education) &&
      h.section.class('grid gap-2').children(
        Typography.h3(h).children(ResumeFormat.resumeHeadings.education),
        document.education.map((school, index) =>
          h.div
            .key(String(index))
            .children(text(h).children(school.school), text(h).children(school.detail)),
        ),
      ),
    Array.isReadonlyArrayNonEmpty(document.certifications) &&
      h.section.class('grid gap-2').children(
        Typography.h3(h).children(ResumeFormat.resumeHeadings.certifications),
        document.certifications.map((item, index) => text(h).key(String(index)).children(item)),
      ),
    Array.isReadonlyArrayNonEmpty(document.skills) &&
      h.section.class('grid gap-2').children(
        Typography.h3(h).children(ResumeFormat.resumeHeadings.skills),
        document.skills.map((group) =>
          text(h).key(group.label).children(ResumeFormat.skillLine(group)),
        ),
      ),
  ];
}

export function snapshots(
  h: Html.H<Message>,
  items: NonNullable<Resume.Resume['snapshots']>,
  sources: ResumeDocument.ResumeSources,
  postingKeys: ReadonlyArray<string>,
  company: string,
  open: boolean,
  version: number | null,
) {
  return h.section.class('grid justify-items-start gap-2 border-t border-line pt-4').children(
    button(h, { variant: 'ghost', size: 'sm', onPress: Message.ToggledVersions() })
      .attr('aria-expanded', open ? 'true' : 'false')
      .children(`${open ? 'Hide saved versions' : 'Saved versions'} (${items.length})`),
    open &&
      h.div
        .attrs({ role: 'list', 'aria-label': 'Saved resume versions' })
        .class('grid w-full')
        .children(
          items.toReversed().map((item) => {
            const selected = version === item.version;
            const document = selected
              ? Snapshots.snapshotDocumentOf(item, sources, postingKeys)
              : null;
            return h.div
              .key(String(item.version))
              .attr('role', 'listitem')
              .class('grid justify-items-start gap-2 border-b border-line py-3 last:border-b-0')
              .children(
                h.div
                  .class('flex flex-wrap gap-x-3 gap-y-1 text-body tabular-nums')
                  .children(
                    h.span.class('font-medium').children(`Version ${item.version}`),
                    h.span.class('text-fg-muted').children(snapshotReasons[item.reason]),
                    h.span.class('text-fg-muted').children(item.savedAt.slice(0, 10)),
                  ),
                button(h, {
                  variant: 'ghost',
                  size: 'sm',
                  onPress: Message.ToggledVersion({ version: item.version }),
                })
                  .attr('aria-expanded', selected ? 'true' : 'false')
                  .children(selected ? 'Hide version' : 'View version'),
                document &&
                  h.div
                    .class('grid gap-3')
                    .children(
                      h.pre
                        .class('whitespace-pre-wrap font-sans')
                        .children(ResumeDocument.resumeText(document)),
                      downloads(h, document, company),
                    ),
              );
          }),
        ),
  );
}

export function rewriteControls(
  h: Html.H<Message>,
  state: Screen.Model,
  job: typeof StudioQuery.jobDetail.Type | null,
  canEdit: boolean,
) {
  const disabled = !canEdit || state.draft !== null;
  return [
    state.connected &&
      (!job || job.fit?.state === 'rated') &&
      button(h, {
        variant: 'outline',
        disabled,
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
          disabled,
          onPress: Message.Perform({
            operation: Operation.Write({
              flagged: job ? PromptGuard.hasJobAlerts(job.job, job.fit ?? undefined) : false,
            }),
          }),
        }).children('Confirm rewrite'),
      ),
  ];
}
