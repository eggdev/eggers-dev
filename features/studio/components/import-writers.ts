import {
  addFact,
  addProject,
  addRole,
  factRecord,
  markPrivate,
  projectRecord,
  roleRecord,
} from '@repo/bank/contract/bank';
import type { ProjectTechnology } from '@repo/bank/contract/bank';
import { addCertification, addEducation } from '@repo/bank/contract/credentials';
import type { HeldOf, ImportWriters } from '@repo/bank/contract/import-run';
import { addTechnology } from '@repo/bank/contract/technology-commands';
import { useCredentials, useTechnologies } from '@repo/bank/ui/use-bank';
import { useCommand, useRecords, useStampedRun } from '@repo/sync/ui/sync-provider';

/*
 * The two hooks that an import needs from the object pool: its commands, run
 * as the owner through the sync engine as the forms run them, and a read of
 * what the bank holds of each step's record.
 */

/** The commands of an import, as stamped runs that give their transactions. */
export function useImportWriters(): ImportWriters {
  const role = useStampedRun(addRole);
  const project = useStampedRun(addProject);
  const fact = useStampedRun(addFact);
  const technology = useStampedRun(addTechnology);
  const education = useStampedRun(addEducation);
  const certification = useStampedRun(addCertification);
  const mark = useCommand(markPrivate);
  return { role, project, fact, technology, education, certification, markPrivate: mark };
}

/** The records of one kind by ID. */
const byId = <Row extends { readonly id: string }>(rows: ReadonlyArray<Row>) =>
  new Map(rows.map((row) => [row.id, row]));

/** What the bank holds now of the record of each step, as the report and a retry read it. */
export function useHeldOf(): HeldOf {
  const roles = byId(useRecords(roleRecord));
  const projects = byId(useRecords(projectRecord));
  const facts = byId(useRecords(factRecord));
  const technologies = byId<ProjectTechnology>(useTechnologies());
  const credentials = useCredentials();
  const schools = byId(credentials.education);
  const certifications = byId(credentials.certifications);
  return (step) => {
    switch (step.kind) {
      case 'role': {
        return roles.get(step.id);
      }
      case 'project': {
        return projects.get(step.id);
      }
      case 'fact': {
        return facts.get(step.id);
      }
      case 'technology': {
        return technologies.get(step.id);
      }
      case 'education': {
        return schools.get(step.id);
      }
      case 'certification': {
        return certifications.get(step.id);
      }
    }
  };
}
