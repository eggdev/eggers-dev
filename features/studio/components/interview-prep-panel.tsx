import {
  CitedFactList,
  PrepStatus,
  buildEvidenceMap,
  supportStateOf,
} from '@features/studio/components/interview-prep-parts';
import type { PrepGrounding } from '@features/studio/components/interview-prep-parts';
import { SectionTitle } from '@features/studio/components/parts';
import { shareText } from '@features/studio/components/share-text';
import { factRecord, projectRecord, roleRecord, technologyRecord } from '@repo/bank/contract/bank';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { interviewPrepLimits, writeInterviewPrep } from '@repo/jobs/contract/interview-prep';
import type { InterviewPrep } from '@repo/jobs/contract/interview-prep';
import {
  hiringManagerBasisFromVersion,
  prepGroundBankOf,
} from '@repo/jobs/contract/interview-prep-grounding';
import type { Job } from '@repo/jobs/contract/jobs';
import {
  allAvoidTermsOf,
  hasJobAlerts,
  unboundedJobFitAlerts,
} from '@repo/jobs/contract/prompt-guard';
import { useFit, useInterviewPrep, useModelConnected } from '@repo/jobs/ui/use-jobs';
import { useDisplayClock } from '@repo/sync/ui/clock';
import { usePendingCommand, useRecords } from '@repo/sync/ui/sync-provider';
import { useState } from 'react';
import { Platform, View } from 'react-native';

function HiringManagerNoteCard({
  note,
  factIds,
  storedBasis,
  grounding,
}: {
  readonly note: string;
  readonly factIds: ReadonlyArray<string>;
  readonly storedBasis: string;
  readonly grounding: PrepGrounding;
}) {
  const [copied, setCopied] = useState('');
  if (!note) {
    return null;
  }
  const support = supportStateOf(note, factIds, storedBasis, grounding);
  if (support !== 'supported') {
    return (
      <View className="gap-1 rounded-surface border border-line bg-surface-raised p-3.5">
        <Text variant="label">Hiring manager note</Text>
        <Text variant="caption" tone="danger" className="text-pretty">
          {support === 'removed'
            ? 'Cited bank evidence was removed. Regenerate interview prep to refresh this note.'
            : 'Cited bank evidence changed. Regenerate interview prep to refresh this note.'}
        </Text>
      </View>
    );
  }
  const copyNote = async () => {
    if (Platform.OS !== 'web') {
      await shareText(note);
      return;
    }
    try {
      await navigator.clipboard.writeText(note);
      setCopied('Note copied.');
    } catch {
      setCopied('Could not copy automatically. Select the text below.');
    }
  };
  return (
    <View className="gap-2 rounded-surface border border-line bg-surface-raised p-3.5">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text variant="label">Hiring manager note</Text>
        <Button size="compact" variant="quiet" onPress={copyNote}>
          {Platform.OS === 'web' ? 'Copy note' : 'Share note'}
        </Button>
      </View>
      <Text variant="caption" selectable className="whitespace-pre-line text-pretty">
        {note}
      </Text>
      {copied ? (
        <Text role="status" variant="caption" tone="muted">
          {copied}
        </Text>
      ) : null}
      <CitedFactList factIds={factIds} evidenceMap={grounding.evidenceMap} />
    </View>
  );
}

function QuestionAnswerBody({
  answer,
  factIds,
  storedBasis,
  gap,
  grounding,
}: {
  readonly answer: string;
  readonly factIds: ReadonlyArray<string>;
  readonly storedBasis: string;
  readonly gap: string;
  readonly grounding: PrepGrounding;
}) {
  if (!answer) {
    return (
      <Text variant="caption" tone="danger" className="text-pretty">
        {`Bank gap: ${gap || 'No matching fact recorded yet.'}`}
      </Text>
    );
  }
  const support = supportStateOf(answer, factIds, storedBasis, grounding);
  if (support !== 'supported') {
    return (
      <Text variant="caption" tone="danger" className="text-pretty">
        {support === 'removed'
          ? 'Cited bank evidence was removed. Regenerate interview prep to refresh this answer.'
          : 'Cited bank evidence changed. Regenerate interview prep to refresh this answer.'}
      </Text>
    );
  }
  return (
    <>
      <Text variant="caption" selectable className="text-pretty">
        {answer}
      </Text>
      <CitedFactList factIds={factIds} evidenceMap={grounding.evidenceMap} />
    </>
  );
}

function PrepContent({
  prep,
  grounding,
}: {
  readonly prep: InterviewPrep;
  readonly grounding: PrepGrounding;
}) {
  const hasContent =
    prep.roleProblems.length > 0 || prep.questions.length > 0 || prep.hiringManagerNote !== '';
  if (!hasContent) {
    return null;
  }
  return (
    <View className="gap-5">
      {prep.roleProblems.length > 0 ? (
        <View className="gap-2.5">
          <Text variant="label">Problems this role is hired to solve</Text>
          {prep.roleProblems.map((item, index) => (
            <View
              key={`${String(index)}-${item.problem}`}
              className="gap-1 rounded-surface border border-line bg-surface-raised p-3.5"
            >
              <Text variant="caption" className="font-medium text-pretty">
                {item.problem}
              </Text>
              {item.evidence ? (
                <Text variant="caption" tone="muted" className="text-pretty">
                  {item.evidence}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
      {prep.questions.length > 0 ? (
        <View className="gap-3">
          <Text variant="label">Likely questions & grounded answers</Text>
          {prep.questions.map((item, index) => (
            <View
              key={`${String(index)}-${item.question}`}
              className="gap-2 rounded-surface border border-line bg-surface-raised p-3.5"
            >
              <Text variant="caption" className="font-semibold text-pretty">
                {item.question}
              </Text>
              <QuestionAnswerBody
                answer={item.answer}
                factIds={item.factIds}
                storedBasis={item.basis ?? ''}
                gap={item.gap ?? ''}
                grounding={grounding}
              />
            </View>
          ))}
        </View>
      ) : null}
      <HiringManagerNoteCard
        note={prep.hiringManagerNote}
        factIds={prep.hiringManagerFactIds}
        storedBasis={hiringManagerBasisFromVersion(prep.bankVersion)}
        grounding={grounding}
      />
    </View>
  );
}

const prepButtonLabel = (flagged: boolean, hasPrep: boolean): string => {
  if (flagged) {
    return hasPrep ? 'Regenerate around alert' : 'Prepare around alert';
  }
  return hasPrep ? 'Regenerate interview prep' : 'Prepare for interview';
};

/** Private grounded interview prep panel for one job on the Job screen. */
export function InterviewPrepPanel({ job }: { readonly job: Job }) {
  const prep = useInterviewPrep(job.id);
  const fit = useFit(job.id);
  const modelStatus = useModelConnected();
  const connected = modelStatus !== false;
  const roles = useRecords(roleRecord);
  const facts = useRecords(factRecord);
  const projects = useRecords(projectRecord);
  const technologies = useRecords(technologyRecord);
  const evidenceMap = buildEvidenceMap(facts, projects);
  const hasEvidence = evidenceMap.size > 0;
  const checking = modelStatus === undefined && prep === undefined;
  const showAction =
    (modelStatus === true || (modelStatus === undefined && prep !== undefined)) && hasEvidence;
  const grounding: PrepGrounding = {
    evidenceMap,
    bank: prepGroundBankOf({ roles, projects, facts, technologies }),
    missingTechs: (fit?.technologies ?? [])
      .filter((tech) => tech.count === 0)
      .map((tech) => tech.name),
    avoidTerms: allAvoidTermsOf(unboundedJobFitAlerts(job, fit)),
  };
  const generate = usePendingCommand(writeInterviewPrep);
  const flagged = hasJobAlerts(job, fit);
  const now = useDisplayClock();
  const updatedMs = prep ? Date.parse(prep.updatedAt) : Number.NaN;
  const stalled =
    prep?.state === 'writing' &&
    Number.isFinite(updatedMs) &&
    now - updatedMs >= interviewPrepLimits.stoppedAfterMs;
  const writing = prep?.state === 'writing' && !stalled;

  return (
    <View className="gap-4 border-t border-line pt-6" aria-label="Interview prep">
      <SectionTitle>Interview prep</SectionTitle>
      <PrepStatus
        prep={prep}
        connected={connected}
        checking={checking}
        flagged={flagged}
        hasEvidence={hasEvidence}
        stalled={stalled}
      />
      {showAction ? (
        <Button
          size="small"
          className="self-start"
          disabled={generate.pending || writing}
          aria-busy={generate.pending || writing || undefined}
          onPress={() =>
            generate.run(flagged ? { id: job.id, allowFlagged: true } : { id: job.id })
          }
        >
          {writing ? 'Preparing…' : prepButtonLabel(flagged, prep !== undefined)}
        </Button>
      ) : null}
      {generate.refused ? (
        <Text role="alert" tone="danger" variant="caption">
          {generate.refused.reason}
        </Text>
      ) : null}
      {prep ? <PrepContent prep={prep} grounding={grounding} /> : null}
    </View>
  );
}
