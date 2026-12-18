import { fitProblemText } from '@features/studio/components/fit-parts';
import { SectionTitle } from '@features/studio/components/parts';
import { shareText } from '@features/studio/components/share-text';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { useBudgetUsedUp } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import { factRecord, projectRecord } from '@repo/bank/contract/bank';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { interviewPrepLimits, writeInterviewPrep } from '@repo/jobs/contract/interview-prep';
import type { InterviewPrep } from '@repo/jobs/contract/interview-prep';
import type { Job } from '@repo/jobs/contract/jobs';
import { hasJobAlerts } from '@repo/jobs/contract/prompt-guard';
import { useFit, useInterviewPrep, useModelConnected } from '@repo/jobs/ui/use-jobs';
import { useDisplayClock } from '@repo/sync/ui/clock';
import { usePendingCommand, useRecords } from '@repo/sync/ui/sync-provider';
import { useState } from 'react';
import { Platform, View } from 'react-native';

type CitedEvidence = {
  readonly id: string;
  readonly projectId: string;
  readonly text: string;
  readonly kind: 'fact' | 'learning';
};

const isLiveSupported = (
  factIds: ReadonlyArray<string>,
  evidenceMap: ReadonlyMap<string, CitedEvidence>,
): boolean => factIds.length > 0 && factIds.every((id) => evidenceMap.has(id));

function PrepStatus({
  prep,
  connected,
  flagged,
  hasEvidence,
  stalled,
}: {
  readonly prep: InterviewPrep | undefined;
  readonly connected: boolean;
  readonly flagged: boolean;
  readonly hasEvidence: boolean;
  readonly stalled: boolean;
}) {
  const budgetUsedUp = useBudgetUsedUp();
  const ready =
    prep !== undefined &&
    (prep.roleProblems.length > 0 || prep.questions.length > 0 || prep.hiringManagerNote !== '');
  if (!connected) {
    return (
      <Text variant="caption" tone="muted">
        Interview prep needs the studio model, which is not connected.
      </Text>
    );
  }
  if (!hasEvidence) {
    return (
      <Text variant="caption" tone="muted">
        Add facts or learning lessons to your knowledge bank first so interview answers stay
        grounded.
      </Text>
    );
  }
  if (stalled) {
    return (
      <Text role="alert" variant="caption" tone="danger">
        {`Previous interview prep run stalled after 5 minutes. Regenerate to try again.${ready ? ' The previous notes stay below until ready.' : ''}`}
      </Text>
    );
  }
  if (prep?.state === 'writing') {
    return (
      <Text role="status" variant="caption">
        {`Preparing interview notes…${ready ? ' The previous notes stay below until ready.' : ''}`}
      </Text>
    );
  }
  if (prep?.state === 'failed' && prep.problem !== '') {
    const problemCopy =
      flagged && prep.problem === 'refused'
        ? 'Automatic interview prep is blocked because this listing raised a prompt-injection alert.'
        : fitProblemText(prep.problem, budgetUsedUp);
    return (
      <Text role="alert" variant="caption" tone="danger">
        {`Could not prepare interview notes. ${problemCopy}`}
      </Text>
    );
  }
  if (flagged && !prep) {
    return (
      <Text variant="caption" tone="danger">
        Auto-prep is disabled for flagged listings. Choose “Prepare around alert” to draft prep from
        scrubbed listing text and bank facts only.
      </Text>
    );
  }
  if (!prep) {
    return (
      <Text variant="caption" tone="muted">
        Drafts three role problems, up to six bank-backed Q&As (flagging missing bank evidence), and
        a short hiring-manager note. Moving a clean job to Interviewing prepares this automatically.
      </Text>
    );
  }
  return null;
}

function CitedFactList({
  factIds,
  evidenceMap,
}: {
  readonly factIds: ReadonlyArray<string>;
  readonly evidenceMap: ReadonlyMap<string, CitedEvidence>;
}) {
  const { Link } = useStudioRouter();
  const cited = factIds.flatMap((id) => {
    const item = evidenceMap.get(id);
    return item ? [item] : [];
  });
  if (cited.length === 0) {
    return null;
  }
  return (
    <View className="gap-1.5 border-l-2 border-line pl-3">
      {cited.map((item) => (
        <View key={item.id} className="gap-0.5">
          <Text variant="caption" tone="muted" className="text-pretty">
            {item.kind === 'learning' ? `Learning: ${item.text}` : item.text}
          </Text>
          <Link href={studioPaths.project(item.projectId)}>
            <Button size="compact" variant="quiet" className="self-start">
              {item.kind === 'learning' ? 'Open lesson in bank' : 'Open fact in bank'}
            </Button>
          </Link>
        </View>
      ))}
    </View>
  );
}

function HiringManagerNoteCard({
  note,
  factIds,
  evidenceMap,
}: {
  readonly note: string;
  readonly factIds: ReadonlyArray<string>;
  readonly evidenceMap: ReadonlyMap<string, CitedEvidence>;
}) {
  const [copied, setCopied] = useState('');
  if (!note) {
    return null;
  }
  if (!isLiveSupported(factIds, evidenceMap)) {
    return (
      <View className="gap-1 rounded-surface border border-line bg-surface-raised p-3.5">
        <Text variant="label">Hiring manager note</Text>
        <Text variant="caption" tone="danger" className="text-pretty">
          Cited bank evidence was removed. Regenerate interview prep to refresh this note.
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
      <CitedFactList factIds={factIds} evidenceMap={evidenceMap} />
    </View>
  );
}

function QuestionAnswerBody({
  answer,
  factIds,
  gap,
  evidenceMap,
}: {
  readonly answer: string;
  readonly factIds: ReadonlyArray<string>;
  readonly gap: string;
  readonly evidenceMap: ReadonlyMap<string, CitedEvidence>;
}) {
  if (!answer) {
    return (
      <Text variant="caption" tone="danger" className="text-pretty">
        {`Bank gap: ${gap || 'No matching fact recorded yet.'}`}
      </Text>
    );
  }
  if (!isLiveSupported(factIds, evidenceMap)) {
    return (
      <Text variant="caption" tone="danger" className="text-pretty">
        Cited bank evidence was removed. Regenerate interview prep to refresh this answer.
      </Text>
    );
  }
  return (
    <>
      <Text variant="caption" selectable className="text-pretty">
        {answer}
      </Text>
      <CitedFactList factIds={factIds} evidenceMap={evidenceMap} />
    </>
  );
}

function PrepContent({
  prep,
  evidenceMap,
}: {
  readonly prep: InterviewPrep;
  readonly evidenceMap: ReadonlyMap<string, CitedEvidence>;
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
                gap={item.gap ?? ''}
                evidenceMap={evidenceMap}
              />
            </View>
          ))}
        </View>
      ) : null}
      <HiringManagerNoteCard
        note={prep.hiringManagerNote}
        factIds={prep.hiringManagerFactIds}
        evidenceMap={evidenceMap}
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
  const connected = useModelConnected() !== false;
  const facts = useRecords(factRecord);
  const projects = useRecords(projectRecord);
  const evidenceMap = new Map<string, CitedEvidence>();
  for (const fact of facts) {
    if (fact.text.trim() !== '') {
      evidenceMap.set(fact.id, {
        id: fact.id,
        projectId: fact.projectId,
        text: fact.text,
        kind: 'fact',
      });
    }
  }
  for (const project of projects) {
    const learning = project.learning.trim();
    if (learning !== '') {
      const id = `learning:${project.id}`;
      evidenceMap.set(id, { id, projectId: project.id, text: learning, kind: 'learning' });
    }
  }
  const hasEvidence = evidenceMap.size > 0;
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
        flagged={flagged}
        hasEvidence={hasEvidence}
        stalled={stalled}
      />
      {connected && hasEvidence ? (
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
      {prep ? <PrepContent prep={prep} evidenceMap={evidenceMap} /> : null}
    </View>
  );
}
