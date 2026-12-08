import { SavedField } from '@features/studio/components/autosave';
import { fitProblemText } from '@features/studio/components/fit-parts';
import { SectionTitle } from '@features/studio/components/parts';
import {
  groundingFrom,
  headerOf,
  resumeDocumentOf,
  resumeHeadings,
  resumeSections,
  roleDetail,
  roleTitle,
  skillsOf,
} from '@features/studio/components/resume-export';
import type { ResumeEntry, ResumeSources } from '@features/studio/components/resume-export';
import { hiddenLinesLabel, hiddenLinesOf } from '@features/studio/components/resume-hidden';
import {
  CoveragePanel,
  CredentialSections,
  ResumeExport,
  SameCompanyNote,
} from '@features/studio/components/resume-parts';
import { PointsPanel } from '@features/studio/components/resume-points';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { useBudgetUsedUp } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import { factRecord } from '@repo/bank/contract/bank';
import type { Fact } from '@repo/bank/contract/bank';
import { useBank, useBankVersion, useCredentials, useTechnologies } from '@repo/bank/ui/use-bank';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import { editResume, resumeLimits, resumeRecord, writeResume } from '@repo/jobs/contract/resume';
import type { Resume } from '@repo/jobs/contract/resume';
import { claimProblem } from '@repo/jobs/contract/resume-claims';
import { useFit, useJobs, useModelConnected, useResume } from '@repo/jobs/ui/use-jobs';
import { useProfile } from '@repo/profile/ui/use-profile';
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
              Your profile headline and pitch.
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

/**
 * The resume: the header from the profile, then Summary, Experience,
 * Projects and Skills, each line with its facts, then the exports, every
 * point of the posting with the lines that answer it, and the posting's
 * keyword coverage. Only lines the current bank supports show or
 * export. Edits change one line at a time, so a hidden line stays.
 */
function ResumeDocument({
  job,
  resume,
  fit,
}: {
  readonly job: Job;
  readonly resume: Resume;
  readonly fit: Fit | undefined;
}) {
  const sources: ResumeSources = {
    tree: useBank(),
    technologies: useTechnologies(),
    profile: useProfile(),
    credentials: useCredentials(),
  };
  const bankVersion = useBankVersion({ technologies: true });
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
          id={job.id}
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
    edit.run({ id: job.id, index: resume.lines.length, text, factIds: [factId] });
  return (
    <View className="gap-5">
      {hidden > 0 ? (
        <Text role="status" variant="caption" tone="muted">
          {`${hiddenLinesLabel(hidden)} hidden because their facts changed. Write the resume again to use the current bank.`}
        </Text>
      ) : null}
      {hidden === 0 && resume.bankVersion !== bankVersion ? (
        <Text role="status" variant="caption" tone="muted">
          Your bank changed since this resume. Lines it no longer supports are hidden. Write the
          resume again to use the current bank.
        </Text>
      ) : null}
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
          Reword a line toward the posting. The studio checks it against its facts and refuses any
          number, name, title, date or technology they do not hold. To add information, update the
          bank first.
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
              {lines(entries, `Lines of ${roleTitle(role)}`)}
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
      {skills.length > 0 ? (
        <View className="gap-2">
          <Text variant="label">{resumeHeadings.skills}</Text>
          <Text variant="caption" selectable>
            {skills.map((skill) => skill.name).join(', ')}
          </Text>
        </View>
      ) : null}
      {edit.refused ? (
        <Text role="alert" tone="danger" variant="caption">
          {edit.refused.reason}
        </Text>
      ) : null}
      {empty ? (
        <Text variant="caption">
          No line of this resume is supported by the bank now. Add facts and write it again.
        </Text>
      ) : (
        <ResumeExport document={document} company={job.company} />
      )}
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
    </View>
  );
}

/** What the resume is doing now, above it: writing, stopped, failed or blocked. */
function ResumeStatus({
  resume,
  rated,
  connected,
}: {
  readonly resume: Resume | undefined;
  readonly rated: boolean;
  readonly connected: boolean;
}) {
  const budgetUsedUp = useBudgetUsedUp();
  const kept = (resume?.lines.length ?? 0) > 0;
  if (!connected) {
    return (
      <Text variant="caption" tone="muted">
        Resumes need the studio model, which is not connected.
      </Text>
    );
  }
  if (resume?.state === 'writing') {
    return (
      <Text role="status" variant="caption">
        {`Writing your resume…${kept ? ' The last one stays below until the new one is ready.' : ''} If nothing changes within five minutes, write it again.`}
      </Text>
    );
  }
  if (resume?.state === 'failed' && resume.problem !== '') {
    return (
      <Text role="alert" variant="caption" tone="danger">
        {`The studio could not write this resume. ${fitProblemText(resume.problem, budgetUsedUp)}${kept ? ' The last resume stays below.' : ''}`}
      </Text>
    );
  }
  if (!rated && !kept) {
    return (
      <Text variant="caption" tone="muted">
        Rate this job before writing a resume. Saving a rated job writes its resume by itself.
      </Text>
    );
  }
  return null;
}

/** The resume section of the job screen: its state, the button to write it, and the resume. */
export function ResumeScreen({ id }: { readonly id: string }) {
  const resume = useResume(id);
  const fit = useFit(id);
  const jobs = useJobs();
  const resumes = useRecords(resumeRecord);
  const connected = useModelConnected() !== false;
  const write = usePendingCommand(writeResume);
  const rated = fit?.state === 'rated';
  const job = jobs.find((item) => item.id === id);
  return (
    <View className="gap-4 border-t border-line pt-6" aria-label="Resume">
      <SectionTitle>Resume</SectionTitle>
      <ResumeStatus resume={resume} rated={rated} connected={connected} />
      {job ? <SameCompanyNote job={job} jobs={jobs} resumes={resumes} /> : null}
      {connected && rated ? (
        <Button
          size="small"
          className="self-start"
          disabled={write.pending}
          onPress={() => write.run({ id })}
        >
          {resume ? 'Write resume again' : 'Write resume'}
        </Button>
      ) : null}
      {write.refused ? (
        <Text role="alert" tone="danger" variant="caption">
          {write.refused.reason}
        </Text>
      ) : null}
      {job && resume && resume.lines.length > 0 ? (
        <ResumeDocument job={job} resume={resume} fit={fit} />
      ) : null}
    </View>
  );
}
