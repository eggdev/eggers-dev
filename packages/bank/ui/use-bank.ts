import { factRecord, projectRecord, roleRecord, technologyRecord } from '@repo/bank/contract/bank';
import type { ProjectTechnology } from '@repo/bank/contract/bank';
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
