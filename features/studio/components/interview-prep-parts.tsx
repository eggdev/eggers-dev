import { fitProblemText } from '@features/studio/components/fit-parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { useBudgetUsedUp } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import type { Fact, Project } from '@repo/bank/contract/bank';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import type { InterviewPrep } from '@repo/jobs/contract/interview-prep';
import { evidenceBasisOf, isGroundedPrepText } from '@repo/jobs/contract/interview-prep-grounding';
import type { PrepGroundBank } from '@repo/jobs/contract/interview-prep-grounding';
import { View } from 'react-native';

export type CitedEvidence = {
  readonly id: string;
  readonly projectId: string;
  readonly text: string;
  readonly kind: 'fact' | 'learning';
};

export type PrepGrounding = {
  readonly evidenceMap: ReadonlyMap<string, CitedEvidence>;
  readonly bank: PrepGroundBank;
  readonly missingTechs: ReadonlyArray<string>;
  readonly avoidTerms: ReadonlyArray<string>;
};

const isLiveSupported = (
  factIds: ReadonlyArray<string>,
  evidenceMap: ReadonlyMap<string, CitedEvidence>,
): boolean => factIds.length > 0 && factIds.every((id) => evidenceMap.has(id));

export function buildEvidenceMap(
  facts: ReadonlyArray<Fact>,
  projects: ReadonlyArray<Project>,
): ReadonlyMap<string, CitedEvidence> {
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
  return evidenceMap;
}

export function supportStateOf(
  text: string,
  factIds: ReadonlyArray<string>,
  storedBasis: string,
  grounding: PrepGrounding,
): 'supported' | 'removed' | 'changed' {
  if (!isLiveSupported(factIds, grounding.evidenceMap)) {
    return 'removed';
  }
  if (storedBasis !== '' && evidenceBasisOf(factIds, grounding.bank) !== storedBasis) {
    return 'changed';
  }
  return isGroundedPrepText({
    text,
    factIds,
    bank: grounding.bank,
    avoidTerms: grounding.avoidTerms,
    missingTechs: grounding.missingTechs,
  })
    ? 'supported'
    : 'changed';
}

const hasReadyContent = (prep: InterviewPrep | undefined): boolean =>
  prep !== undefined &&
  (prep.roleProblems.length > 0 || prep.questions.length > 0 || prep.hiringManagerNote !== '');

const failedPrepMessage = (
  flagged: boolean,
  problem: Exclude<InterviewPrep['problem'], ''>,
  budgetUsedUp: string | null,
) =>
  flagged && problem === 'refused'
    ? 'Automatic interview prep is blocked because this listing raised a prompt-injection alert.'
    : fitProblemText(problem, budgetUsedUp);

export function PrepStatus({
  prep,
  connected,
  checking = false,
  flagged,
  hasEvidence,
  stalled,
}: {
  readonly prep: InterviewPrep | undefined;
  readonly connected: boolean;
  readonly checking?: boolean;
  readonly flagged: boolean;
  readonly hasEvidence: boolean;
  readonly stalled: boolean;
}) {
  const budgetUsedUp = useBudgetUsedUp();
  const ready = hasReadyContent(prep);
  if (!connected) {
    return (
      <Text variant="caption" tone="muted">
        Interview prep needs the studio model, which is not connected.
      </Text>
    );
  }
  if (checking) {
    return (
      <Text variant="caption" tone="muted">
        Checking whether the studio model is connected…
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
    return (
      <Text role="alert" variant="caption" tone="danger">
        {`Could not prepare interview notes. ${failedPrepMessage(flagged, prep.problem, budgetUsedUp)}`}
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

export function CitedFactList({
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
