import { fitProblemText } from '@features/studio/components/fit-parts';
import { SectionTitle } from '@features/studio/components/parts';
import { shareText } from '@features/studio/components/share-text';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { useBudgetUsedUp } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import { factRecord } from '@repo/bank/contract/bank';
import type { Fact } from '@repo/bank/contract/bank';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { writeInterviewPrep } from '@repo/jobs/contract/interview-prep';
import type { InterviewPrep } from '@repo/jobs/contract/interview-prep';
import type { Job } from '@repo/jobs/contract/jobs';
import { hasJobAlerts } from '@repo/jobs/contract/prompt-guard';
import { useFit, useInterviewPrep, useModelConnected } from '@repo/jobs/ui/use-jobs';
import { usePendingCommand, useRecords } from '@repo/sync/ui/sync-provider';
import { useState } from 'react';
import { Platform, View } from 'react-native';

function PrepStatus({
  prep,
  connected,
  flagged,
  hasFacts,
}: {
  readonly prep: InterviewPrep | undefined;
  readonly connected: boolean;
  readonly flagged: boolean;
  readonly hasFacts: boolean;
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
  if (!hasFacts) {
    return (
      <Text variant="caption" tone="muted">
        Add facts to your knowledge bank first so interview answers stay grounded.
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
  factMap,
}: {
  readonly factIds: ReadonlyArray<string>;
  readonly factMap: ReadonlyMap<string, Fact>;
}) {
  const { Link } = useStudioRouter();
  const cited = factIds.flatMap((id) => {
    const fact = factMap.get(id);
    return fact ? [fact] : [];
  });
  if (cited.length === 0) {
    return null;
  }
  return (
    <View className="gap-1.5 border-l-2 border-line pl-3">
      {cited.map((fact) => (
        <View key={fact.id} className="gap-0.5">
          <Text variant="caption" tone="muted" className="text-pretty">
            {fact.text}
          </Text>
          <Link href={studioPaths.project(fact.projectId)}>
            <Button size="compact" variant="quiet" className="self-start">
              Open fact in bank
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
  factMap,
}: {
  readonly note: string;
  readonly factIds: ReadonlyArray<string>;
  readonly factMap: ReadonlyMap<string, Fact>;
}) {
  const [copied, setCopied] = useState('');
  if (!note) {
    return null;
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
      <CitedFactList factIds={factIds} factMap={factMap} />
    </View>
  );
}

function PrepContent({
  prep,
  factMap,
}: {
  readonly prep: InterviewPrep;
  readonly factMap: ReadonlyMap<string, Fact>;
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
              {item.answer ? (
                <>
                  <Text variant="caption" selectable className="text-pretty">
                    {item.answer}
                  </Text>
                  <CitedFactList factIds={item.factIds} factMap={factMap} />
                </>
              ) : (
                <Text variant="caption" tone="danger" className="text-pretty">
                  {`Bank gap: ${item.gap || 'No matching fact recorded yet.'}`}
                </Text>
              )}
            </View>
          ))}
        </View>
      ) : null}
      <HiringManagerNoteCard
        note={prep.hiringManagerNote}
        factIds={prep.hiringManagerFactIds}
        factMap={factMap}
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
  const factMap = new Map(facts.map((fact) => [fact.id, fact]));
  const hasFacts = facts.some((fact) => fact.text.trim() !== '');
  const generate = usePendingCommand(writeInterviewPrep);
  const flagged = hasJobAlerts(job, fit);
  const writing = prep?.state === 'writing';

  return (
    <View className="gap-4 border-t border-line pt-6" aria-label="Interview prep">
      <SectionTitle>Interview prep</SectionTitle>
      <PrepStatus prep={prep} connected={connected} flagged={flagged} hasFacts={hasFacts} />
      {connected && hasFacts ? (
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
      {prep ? <PrepContent prep={prep} factMap={factMap} /> : null}
    </View>
  );
}
