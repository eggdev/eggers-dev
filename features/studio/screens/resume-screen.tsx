import { SavedField } from '@features/studio/components/autosave';
import { fitProblemSentences } from '@features/studio/components/fit-parts';
import { SectionTitle } from '@features/studio/components/parts';
import {
  factTextsOf,
  headerOf,
  printResume,
  resumeSections,
  resumeText,
  roleHeading,
} from '@features/studio/components/resume-export';
import type { ResumeEntry } from '@features/studio/components/resume-export';
import { shareText } from '@features/studio/components/share-text';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { factRecord } from '@repo/bank/contract/bank';
import type { Fact } from '@repo/bank/contract/bank';
import { useBank, useBankVersion } from '@repo/bank/ui/use-bank';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { editResume, resumeLimits, writeResume } from '@repo/jobs/contract/resume';
import type { Resume } from '@repo/jobs/contract/resume';
import { citedLine } from '@repo/jobs/contract/resume-grounding';
import { useFit, useModelConnected, useResume } from '@repo/jobs/ui/use-jobs';
import { useProfile } from '@repo/profile/ui/use-profile';
import { usePendingCommand, useRecords } from '@repo/sync/ui/sync-provider';
import { useState } from 'react';
import { Platform, View } from 'react-native';

/** The bank's own sentences behind one line, shown on request, each with a link to its project. */
function CitedFacts({ factIds }: { readonly factIds: ReadonlyArray<string> }) {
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

/** One line: a field that saves only this line by its index, or plain text while a rewrite runs. */
function ResumeLine({
  id,
  entry,
  label,
  editable,
  facts,
  save,
}: {
  readonly id: string;
  readonly entry: ResumeEntry;
  readonly label: string;
  readonly editable: boolean;
  readonly facts: ReadonlyMap<string, string>;
  readonly save: (input: { id: string; index: number; text: string }) => void;
}) {
  const { line, index } = entry;
  return (
    <View role="listitem" className="gap-2">
      {editable ? (
        <SavedField
          label={label}
          multiline
          maxLength={resumeLimits.line}
          value={line.text}
          problemOf={(value) =>
            citedLine({ ...line, text: value }, facts, 'prefix')
              ? undefined
              : 'Keep the start of a sentence from a fact this line cites.'
          }
          save={(text) => save({ id, index, text })}
        />
      ) : (
        <Text variant="body" selectable>
          {line.text}
        </Text>
      )}
      <CitedFacts factIds={line.factIds} />
    </View>
  );
}

/** Copy and Print / Save as PDF on the web, the share sheet on a phone. */
function ResumeExport({ text, print }: { readonly text: string; readonly print: () => boolean }) {
  const [message, setMessage] = useState('');
  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap gap-2">
        {Platform.OS === 'web' ? (
          <>
            <Button
              size="small"
              onPress={async () => {
                try {
                  await navigator.clipboard.writeText(text);
                  setMessage('Resume copied.');
                } catch {
                  setMessage('The browser could not copy. Select the text and copy it.');
                }
              }}
            >
              Copy text
            </Button>
            <Button
              size="small"
              onPress={() =>
                setMessage(
                  print()
                    ? 'Choose Save as PDF in the print dialog.'
                    : 'Allow pop-ups to open the print dialog.',
                )
              }
            >
              Print / Save as PDF
            </Button>
          </>
        ) : (
          <Button size="small" onPress={() => shareText(text)}>
            Share
          </Button>
        )}
      </View>
      {message ? (
        <Text role="status" variant="caption">
          {message}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The resume: the profile header, then each role, project and line from the
 * bank, each line with its facts. Only lines the current bank supports show,
 * copy or print. Edits change one line at a time, so a hidden line stays.
 */
function ResumeDocument({ id, resume }: { readonly id: string; readonly resume: Resume }) {
  const tree = useBank();
  const bankVersion = useBankVersion();
  const profile = useProfile();
  const edit = usePendingCommand(editResume);
  const facts = factTextsOf(tree);
  const sections = resumeSections(resume.lines, tree);
  const { name, contact } = headerOf(profile);
  const editable = resume.state !== 'writing';
  const numberOf = new Map(
    sections
      .flatMap((section) => section.projects.flatMap((node) => node.entries))
      .map((entry, at) => [entry.index, at + 1]),
  );
  return (
    <View className="gap-4">
      {resume.bankVersion === bankVersion ? null : (
        <Text role="status" variant="caption" tone="muted">
          Your bank changed since this resume. Lines it no longer supports are hidden. Write the
          resume again to use the current bank.
        </Text>
      )}
      <View className="gap-1">
        {name ? <Text variant="label">{name}</Text> : null}
        {contact ? (
          <Text variant="caption" tone="muted" selectable>
            {contact}
          </Text>
        ) : null}
      </View>
      {editable ? (
        <Text variant="caption" tone="muted">
          Edit a line by shortening it from the start of its sentence. To add information, update
          the bank first.
        </Text>
      ) : null}
      {sections.map(({ role, projects }) => {
        const { title, dates } = roleHeading(role);
        return (
          <View key={role?.id ?? 'outside'} className="gap-3">
            <View>
              <Text variant="label">{title}</Text>
              {dates ? (
                <Text variant="caption" tone="muted">
                  {dates}
                </Text>
              ) : null}
            </View>
            {projects.map(({ project, entries }) => (
              <View key={project.id} className="gap-3">
                <Text variant="caption" className="font-medium">
                  {project.name.trim() || 'Untitled project'}
                </Text>
                <View
                  role="list"
                  aria-label={`Lines of ${project.name.trim() || 'a project'}`}
                  className="gap-4"
                >
                  {entries.map((entry) => (
                    <ResumeLine
                      key={`line-${entry.index}`}
                      id={id}
                      entry={entry}
                      label={`${entry.line.part} ${numberOf.get(entry.index) ?? ''}`}
                      editable={editable}
                      facts={facts}
                      save={edit.run}
                    />
                  ))}
                </View>
              </View>
            ))}
          </View>
        );
      })}
      {edit.refused ? (
        <Text role="alert" tone="danger" variant="caption">
          {edit.refused.reason}
        </Text>
      ) : null}
      {sections.length === 0 ? (
        <Text variant="caption">
          No line of this resume is supported by the bank now. Add facts and write it again.
        </Text>
      ) : (
        <ResumeExport
          text={resumeText(profile, sections)}
          print={() => printResume(profile, sections)}
        />
      )}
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
        {`The studio could not write this resume. ${fitProblemSentences[resume.problem]}${kept ? ' The last resume stays below.' : ''}`}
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
  const connected = useModelConnected() !== false;
  const write = usePendingCommand(writeResume);
  const rated = fit?.state === 'rated';
  return (
    <View className="gap-4 border-t border-line pt-6" aria-label="Resume">
      <SectionTitle>Resume</SectionTitle>
      <ResumeStatus resume={resume} rated={rated} connected={connected} />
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
      {resume && resume.lines.length > 0 ? <ResumeDocument id={id} resume={resume} /> : null}
    </View>
  );
}
