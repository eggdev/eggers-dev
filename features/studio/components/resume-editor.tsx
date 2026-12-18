import { SavedField } from '@features/studio/components/autosave';
import { HiddenLinesNotice, hiddenLinesOf } from '@features/studio/components/resume-hidden';
import {
  CoveragePanel,
  CredentialSections,
  ResumeExport,
} from '@features/studio/components/resume-parts';
import { PointsPanel } from '@features/studio/components/resume-points';
import { ResumeSnapshots, SaveVersionButton } from '@features/studio/components/resume-snapshots';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { factRecord } from '@repo/bank/contract/bank';
import type { Fact } from '@repo/bank/contract/bank';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import { editResume, resumeLimits } from '@repo/jobs/contract/resume';
import type { Resume } from '@repo/jobs/contract/resume';
import { claimProblem } from '@repo/jobs/contract/resume-claims';
import {
  groundingFrom,
  resumeDocumentOf,
  resumeSections,
} from '@repo/jobs/contract/resume-document';
import type { ResumeEntry, ResumeSources } from '@repo/jobs/contract/resume-document';
import { resumeHeadings, skillLine } from '@repo/jobs/contract/resume-format';
import { headerOf, roleDetail, roleTitle } from '@repo/jobs/contract/resume-roles';
import { skillsOf } from '@repo/jobs/contract/resume-skills';
import { usePendingCommand, useRecords } from '@repo/sync/ui/sync-provider';
import { useState } from 'react';
import { View } from 'react-native';

/** The bank's own sentences behind one line, shown on request, each with a link to its project. */
function CitedFacts({
  factIds,
  summary,
}: {
  readonly factIds: ReadonlyArray<string>;
  readonly summary: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { Link } = useStudioRouter();
  const facts = useRecords(factRecord);
  const cited = factIds.flatMap((factId) => facts.filter((fact: Fact) => fact.id === factId));
  return (
    <View className="gap-2">
      <Button
        size="small"
        className="self-start"
        aria-expanded={open}
        onPress={() => setOpen((shown) => !shown)}
      >
        {open ? 'Hide facts behind this line' : 'Facts behind this line'}
      </Button>
      {open ? (
        <View role="group" aria-label="Facts behind this line" className="gap-2">
          {summary ? (
            <Text variant="caption" tone="muted">
              {cited.length > 0
                ? 'Your profile headline, pitch, and how-I-work statement, plus cited facts.'
                : 'Your profile headline, pitch, and how-I-work statement.'}
            </Text>
          ) : null}
          {cited.map((fact) => (
            <View key={fact.id} className="gap-1 border-l-2 border-line pl-3">
              <Text variant="caption">{fact.text}</Text>
              <Link href={studioPaths.project(fact.projectId)}>
                <Button size="small" variant="quiet" className="self-start">
                  Open fact in bank
                </Button>
              </Link>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

type Save = (input: { id: string; index: number; text: string }) => void;

/**
 * One line: a field that saves only this line by its index, or plain text
 * while a rewrite runs. The field runs the rules that need no model as the
 * owner types; the server runs them again with the model's check. A line
 * the check refused says what was refused and why.
 */
function ResumeLine({
  id,
  entry,
  label,
  editable,
  sourcesOf,
  save,
}: {
  readonly id: string;
  readonly entry: ResumeEntry;
  readonly label: string;
  readonly editable: boolean;
  readonly sourcesOf: ReturnType<typeof groundingFrom>['sourcesOf'];
  readonly save: Save;
}) {
  const { line, index } = entry;
  const sources = sourcesOf(line) ?? [];
  return (
    <View role="listitem" className="gap-2">
      {editable ? (
        <SavedField
          label={label}
          multiline
          maxLength={resumeLimits.line}
          value={line.text}
          problemOf={(value) => claimProblem(value, sources) ?? undefined}
          save={(text) => save({ id, index, text })}
        />
      ) : (
        <Text variant="body" selectable>
          {line.text}
        </Text>
      )}
      {line.refused ? (
        <Text variant="caption" tone="muted">
          {`The check refused “${line.refused.text}”: ${line.refused.reason} This line is your fact as you wrote it.`}
        </Text>
      ) : null}
      <CitedFacts factIds={line.factIds} summary={line.part === 'Summary'} />
    </View>
  );
}

/** The lines still waiting for the model's check, which the resume shows once the check ends. */
function CheckingLines({ resume }: { readonly resume: Resume }) {
  const waiting = resume.lines.filter((line) => line.checking);
  if (waiting.length === 0) {
    return null;
  }
  return (
    <View role="status" className="gap-1">
      {waiting.map((line) => (
        <Text key={line.text} variant="caption" tone="muted">
          {`Checking “${line.text}” against its facts…`}
        </Text>
      ))}
    </View>
  );
}

function ResumeFooter({
  resume,
  document,
  sources,
  sections,
  skills,
  postingKeys,
  bankVersion,
  target,
  empty,
  editable,
  addLine,
}: {
  readonly resume: Resume;
  readonly document: ReturnType<typeof resumeDocumentOf>;
  readonly sources: ResumeSources;
  readonly sections: ReturnType<typeof resumeSections>;
  readonly skills: ReturnType<typeof skillsOf>;
  readonly postingKeys: ReadonlyArray<string>;
  readonly bankVersion: string;
  readonly target?: { readonly job: Job; readonly fit: Fit | undefined };
  readonly empty: boolean;
  readonly editable: boolean;
  readonly addLine: (factId: string, text: string) => void;
}) {
  const fit = target?.fit;
  const company = target?.job.company ?? '';
  return (
    <>
      {empty ? (
        <Text variant="caption">
          No line of this resume is supported by the bank now. Add facts and write it again.
        </Text>
      ) : (
        <View className="gap-3">
          <ResumeExport document={document} company={company} />
          <SaveVersionButton resume={resume} />
        </View>
      )}
      <ResumeSnapshots
        snapshots={resume.snapshots}
        sources={sources}
        postingKeys={postingKeys}
        company={company}
      />
      {fit?.state === 'rated' && editable ? (
        <>
          <PointsPanel
            fit={fit}
            sections={sections}
            tree={sources.tree}
            stale={fit.bankVersion !== bankVersion}
            add={addLine}
          />
          <CoveragePanel
            fit={fit}
            sections={sections}
            skills={skills}
            tree={sources.tree}
            add={addLine}
          />
        </>
      ) : null}
    </>
  );
}

/**
 * The resume: the header from the profile, then Summary, Experience,
 * Projects and Skills, each line with its facts, then the exports, every
 * point of the posting with the lines that answer it, and the posting's
 * keyword coverage. Only lines the current bank supports show or
 * export. Edits change one line at a time, so a hidden line stays.
 */
export function ResumeEditor({
  resume,
  sources,
  bankVersion,
  target,
}: {
  readonly resume: Resume;
  readonly sources: ResumeSources;
  readonly bankVersion: string;
  readonly target?: { readonly job: Job; readonly fit: Fit | undefined };
}) {
  const fit = target?.fit;
  const edit = usePendingCommand(editResume);
  const sections = resumeSections(resume.lines, sources);
  const hidden = hiddenLinesOf(resume.lines, sources);
  const postingKeys = (fit?.technologies ?? []).map((technology) => technology.key) ?? [];
  const skills = skillsOf(sections, sources, postingKeys);
  const document = resumeDocumentOf(sources.profile, sections, skills, sources.credentials);
  const { sourcesOf } = groundingFrom(sources);
  const { name, contact } = headerOf(sources.profile);
  const editable = resume.state !== 'writing';
  const numberOf = new Map(
    [
      ...sections.summary,
      ...[...sections.roles, ...sections.projects].flatMap((section) => section.entries),
    ].map((entry, at) => [entry.index, at + 1]),
  );
  const lines = (entries: ReadonlyArray<ResumeEntry>, listLabel: string) => (
    <View role="list" aria-label={listLabel} className="gap-4">
      {entries.map((entry) => (
        <ResumeLine
          key={`line-${String(entry.index)}`}
          id={resume.id}
          entry={entry}
          label={`${entry.line.part} ${String(numberOf.get(entry.index) ?? '')}`}
          editable={editable}
          sourcesOf={sourcesOf}
          save={edit.run}
        />
      ))}
    </View>
  );
  const empty = sections.summary.length + sections.roles.length + sections.projects.length === 0;
  const addLine = (factId: string, text: string) =>
    edit.run({ id: resume.id, index: resume.lines.length, text, factIds: [factId] });
  return (
    <View className="gap-5">
      <HiddenLinesNotice hidden={hidden} bankChanged={resume.bankVersion !== bankVersion} />
      <View className="gap-1">
        {name ? <Text variant="label">{name}</Text> : null}
        {contact.length > 0 ? (
          <Text variant="caption" tone="muted" selectable>
            {contact.join(' | ')}
          </Text>
        ) : null}
      </View>
      {editable ? (
        <Text variant="caption" tone="muted">
          {target ? 'Reword a line toward the posting.' : 'Reword a line for your general resume.'}{' '}
          The studio checks it against its facts and refuses any number, name, title, date or
          technology they do not hold. To add information, update the bank first.
        </Text>
      ) : null}
      <CheckingLines resume={resume} />
      {sections.summary.length > 0 ? (
        <View className="gap-3">
          <Text variant="label">{resumeHeadings.summary}</Text>
          {lines(sections.summary, 'Lines of the summary')}
        </View>
      ) : null}
      {sections.roles.length > 0 ? (
        <View className="gap-4">
          <Text variant="label">{resumeHeadings.experience}</Text>
          {sections.roles.map(({ role, entries }) => (
            <View key={role.id} className="gap-3">
              <View>
                <Text variant="caption" className="font-medium">
                  {roleTitle(role)}
                </Text>
                <Text variant="caption" tone="muted">
                  {roleDetail(role)}
                </Text>
              </View>
              {entries.length > 0 ? lines(entries, `Lines of ${roleTitle(role)}`) : null}
            </View>
          ))}
        </View>
      ) : null}
      {sections.projects.length > 0 ? (
        <View className="gap-4">
          <Text variant="label">{resumeHeadings.projects}</Text>
          {sections.projects.map(({ key, name: projectName, detail, entries }) => (
            <View key={key} className="gap-3">
              <View>
                <Text variant="caption" className="font-medium">
                  {projectName}
                </Text>
                {detail ? (
                  <Text variant="caption" tone="muted">
                    {detail}
                  </Text>
                ) : null}
              </View>
              {lines(entries, `Lines of ${projectName}`)}
            </View>
          ))}
        </View>
      ) : null}
      <CredentialSections document={document} />
      {document.skills.length > 0 ? (
        <View className="gap-2">
          <Text variant="label">{resumeHeadings.skills}</Text>
          {document.skills.map((group) => (
            <Text key={group.label} variant="caption" selectable>
              {skillLine(group)}
            </Text>
          ))}
        </View>
      ) : null}
      {edit.refused ? (
        <Text role="alert" tone="danger" variant="caption">
          {edit.refused.reason}
        </Text>
      ) : null}
      <ResumeFooter
        resume={resume}
        document={document}
        sources={sources}
        sections={sections}
        skills={skills}
        postingKeys={postingKeys}
        bankVersion={bankVersion}
        target={target}
        empty={empty}
        editable={editable}
        addLine={addLine}
      />
    </View>
  );
}
