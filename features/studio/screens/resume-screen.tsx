import { SavedField } from '@features/studio/components/autosave';
import { SectionTitle } from '@features/studio/components/parts';
import {
  contactOf,
  printResume,
  resumeText,
  supportedLines,
} from '@features/studio/components/resume-export';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { factRecord } from '@repo/bank/contract/bank';
import type { Fact } from '@repo/bank/contract/bank';
import { useBankVersion } from '@repo/bank/ui/use-bank';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { editResume, resumeLimits, writeResume } from '@repo/jobs/contract/resume';
import type { Resume } from '@repo/jobs/contract/resume';
import { groundedLine } from '@repo/jobs/contract/resume-grounding';
import { useFit, useModelConnected, useResume } from '@repo/jobs/ui/use-jobs';
import { useProfile } from '@repo/profile/ui/use-profile';
import { usePendingCommand, useRecords } from '@repo/sync/ui/sync-provider';
import { useState } from 'react';
import { Platform, View } from 'react-native';

/** The bank's own sentences behind one line, shown on request, each with a link to its project. */
function CitedFacts({
  factIds,
  facts,
}: {
  readonly factIds: ReadonlyArray<string>;
  readonly facts: ReadonlyArray<Fact>;
}) {
  const [open, setOpen] = useState(false);
  const { Link } = useStudioRouter();
  const cited = factIds.flatMap((factId) => facts.filter((fact) => fact.id === factId));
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
      {open
        ? cited.map((fact) => (
            <View key={fact.id} className="gap-1 border-l-2 border-line pl-3">
              <Text variant="caption">{fact.text}</Text>
              <Link href={studioPaths.project(fact.projectId)}>
                <Button size="small" variant="quiet" className="self-start">
                  Open fact in bank
                </Button>
              </Link>
            </View>
          ))
        : null}
    </View>
  );
}

/** A ready resume: the profile header, each supported line with its facts, and the exports. */
function ResumeDocument({ id, resume }: { readonly id: string; readonly resume: Resume }) {
  const bankVersion = useBankVersion();
  const profile = useProfile();
  const facts = useRecords(factRecord);
  const factText = new Map(facts.map((fact) => [fact.id, fact.text]));
  const edit = usePendingCommand(editResume);
  const [message, setMessage] = useState('');
  const lines = supportedLines(resume.lines, factText);
  const contact = contactOf(profile);
  const text = resumeText(profile, resume.lines, factText);
  return (
    <View className="gap-4">
      {resume.bankVersion === bankVersion ? null : (
        <Text role="status" variant="caption" tone="muted">
          Your bank changed. Unsupported lines are hidden. Write again to use the current bank.
        </Text>
      )}
      <Text variant="body" selectable className="whitespace-pre-line">
        {contact}
      </Text>
      <Text variant="caption" tone="muted">
        Edit by shortening a passage from its cited fact. To add information, update the bank first.
      </Text>
      {lines.map((line, index) => (
        <View key={`${resume.updatedAt}:${index}`} className="gap-2">
          <SavedField
            label={`${line.part} ${index + 1}`}
            multiline
            maxLength={resumeLimits.line}
            value={line.text}
            problemOf={(value) =>
              groundedLine({ ...line, text: value }, factText)
                ? undefined
                : 'Quote a passage from a cited fact.'
            }
            save={(value) =>
              edit.run({
                id,
                lines: lines.map((other, at) => (at === index ? { ...other, text: value } : other)),
              })
            }
          />
          <CitedFacts factIds={line.factIds} facts={facts} />
        </View>
      ))}
      {lines.length === 0 ? (
        <Text variant="caption">
          No supported lines remain. Add facts to the bank and write again.
        </Text>
      ) : null}
      {lines.length > 0 && Platform.OS === 'web' ? (
        <View className="flex-row flex-wrap gap-2">
          <Button
            size="small"
            disabled={edit.pending}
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
            disabled={edit.pending}
            onPress={() =>
              setMessage(
                printResume(text)
                  ? 'Choose Save as PDF in the print dialog.'
                  : 'Allow popups to open the print dialog.',
              )
            }
          >
            Print / Save as PDF
          </Button>
        </View>
      ) : null}
      {message ? (
        <Text role="status" variant="caption">
          {message}
        </Text>
      ) : null}
    </View>
  );
}

/** Editable, cited resume on the job screen. Exports recheck current facts. */
export function ResumeScreen({ id }: { readonly id: string }) {
  const resume = useResume(id);
  const fit = useFit(id);
  const connected = useModelConnected();
  const state = resume?.state;
  const write = usePendingCommand(writeResume);
  const edit = usePendingCommand(editResume);
  const refusal = write.refused ?? edit.refused;
  return (
    <View className="gap-4 border-t border-line pt-6" aria-label="Resume">
      <SectionTitle>Resume</SectionTitle>
      {connected === false ? (
        <Text variant="caption" tone="muted">
          Resumes need the studio model, which is not connected.
        </Text>
      ) : null}
      {fit?.state === 'rated' ? null : (
        <Text variant="caption" tone="muted">
          Rate this job before writing a resume. Saving a rated job writes its resume automatically.
        </Text>
      )}
      {state === 'writing' ? (
        <Text role="status" variant="caption">
          Writing your resume…
        </Text>
      ) : null}
      {state === 'failed' ? (
        <Text
          role="alert"
          variant="caption"
          tone="danger"
        >{`The studio could not write this resume (${resume?.problem}). Try again, or check that the bank has facts to quote.`}</Text>
      ) : null}
      {connected !== false && fit?.state === 'rated' && state !== 'writing' ? (
        <Button
          size="small"
          className="self-start"
          disabled={write.pending || edit.pending}
          onPress={() => write.run({ id })}
        >
          {resume ? 'Write resume again' : 'Write resume'}
        </Button>
      ) : null}
      {refusal ? (
        <Text role="alert" tone="danger" variant="caption">
          {refusal.reason}
        </Text>
      ) : null}
      {resume?.state === 'ready' ? <ResumeDocument id={id} resume={resume} /> : null}
    </View>
  );
}
