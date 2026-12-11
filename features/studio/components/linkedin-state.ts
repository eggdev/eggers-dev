import { factRecord, projectRecord, roleRecord } from '@repo/bank/contract/bank';
import type { BankRecords } from '@repo/bank/contract/public';
import { technologiesOf } from '@repo/bank/contract/technology-rollup';
import { useCredentials, useTechnologies } from '@repo/bank/ui/use-bank';
import * as linkedin from '@repo/jobs/contract/linkedin';
import {
  linkedInBankOf,
  linkedInProfileOf,
  linkedInSourcesRemoved,
  linkedInVersionMatches,
} from '@repo/jobs/contract/linkedin-sources';
import { useProfile } from '@repo/profile/ui/use-profile';
import { useRecord, useRecords } from '@repo/sync/ui/sync-provider';

export function useLinkedIn() {
  const copy = useRecord(linkedin.linkedinRecord, linkedin.linkedinId);
  const bank = linkedInBankOf({
    roles: useRecords(roleRecord),
    projects: useRecords(projectRecord),
    facts: useRecords(factRecord),
    technologies: useTechnologies(),
    ...useCredentials(),
  });
  const profile = linkedInProfileOf(useProfile());
  const removed = !!copy?.bankVersion && linkedInSourcesRemoved(bank, copy.bankVersion);
  const stale = !!copy?.bankVersion && !linkedInVersionMatches(bank, profile, copy.bankVersion);
  return { copy, bank, profile, removed, stale };
}

export function linkedInStatus({ copy, removed, stale }: ReturnType<typeof useLinkedIn>) {
  if (removed && copy?.state !== 'writing') {
    return 'Rewrite needed. A source behind this copy was removed or marked private.';
  }
  switch (copy?.state) {
    case 'writing': {
      return 'Writing…';
    }
    case 'failed': {
      return 'Failed';
    }
    case 'ready': {
      return stale ? 'Ready — bank changed since this was written' : 'Ready';
    }
    default: {
      return 'Not written yet';
    }
  }
}

export function linkedInSkillsOf({ roles, projects, technologies }: BankRecords) {
  return technologiesOf(projects, roles, technologies)
    .slice(0, 30)
    .map(({ name }) => name);
}
