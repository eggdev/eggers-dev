import { agentStatsId, agentStatsRecord } from '@repo/bank/contract/agent-stats';
import type { AgentStats } from '@repo/bank/contract/agent-stats';
import { factRecord, projectRecord, roleRecord, technologyRecord } from '@repo/bank/contract/bank';
import type { ProjectTechnology } from '@repo/bank/contract/bank';
import { certificationRecord, educationRecord } from '@repo/bank/contract/credentials';
import type { Certification, Education } from '@repo/bank/contract/credentials';
import { suggestionRecord } from '@repo/bank/contract/suggestions';
import type { WordingSuggestion } from '@repo/bank/contract/suggestions';
import { bankTree, bankVersionOf, factCountOf } from '@repo/bank/contract/tree';
import type { BankTree } from '@repo/bank/contract/tree';
import { useRecords } from '@repo/sync/ui/sync-provider';

/**
 * The bank from the object pool. It loads with the organization group, so a
 * screen needs no gate for it. The tree derives from the records each time
 * one changes; the bank of one owner is small.
 */
export function useBank(): BankTree {
  return bankTree(useRecords(roleRecord), useRecords(projectRecord), useRecords(factRecord));
}

/** The number of facts in the bank, as the sidebar shows it. */
export function useFactCount(): number {
  return factCountOf(useBank());
}

/**
 * The mark of the state of the bank, which a resume and a fit rating keep to
 * tell that the bank changed since. A fit rating reads the confirmed
 * technologies too, so its mark counts them.
 */
export function useBankVersion(options?: { readonly technologies: boolean }): string {
  const technologies = useRecords(technologyRecord);
  return bankVersionOf(
    useRecords(roleRecord),
    useRecords(projectRecord),
    useRecords(factRecord),
    options?.technologies ? technologies : undefined,
  );
}

/** Each technology of each project, in every state. The screens show the confirmed and the suggested ones. */
export function useTechnologies(): ReadonlyArray<ProjectTechnology> {
  return useRecords(technologyRecord);
}

/** The order of schools and certifications: the order the owner added them. */
const byCreation = (a: { createdAt: string; id: string }, b: { createdAt: string; id: string }) =>
  a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

/** The owner's schools and certifications, each in the order the owner added them. */
export function useCredentials(): {
  readonly education: ReadonlyArray<Education>;
  readonly certifications: ReadonlyArray<Certification>;
} {
  return {
    education: useRecords(educationRecord).toSorted(byCreation),
    certifications: useRecords(certificationRecord).toSorted(byCreation),
  };
}

/** The writing coach's suggestions, by ID. See `suggestionIdOf`. */
export function useSuggestions(): ReadonlyMap<string, WordingSuggestion> {
  return new Map(useRecords(suggestionRecord).map((row) => [row.id, row]));
}

/** The agent stats that the server keeps, or undefined before the first upload. */
export function useAgentStats(): AgentStats | undefined {
  return useRecords(agentStatsRecord).find((row) => row.id === agentStatsId);
}
