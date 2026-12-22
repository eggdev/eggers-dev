import * as Bank from '@repo/bank/contract/bank';
import * as BankRepo from '@repo/bank/repo/bank';
import * as CredentialRepo from '@repo/bank/repo/credentials';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

const missing = {
  role: 'This role is not in your bank.',
  project: 'This project is not in your bank.',
  fact: 'This fact is not in your bank.',
  education: 'This school is not in your bank.',
  certification: 'This certification is not in your bank.',
} as const;

/**
 * Sets the "Private" mark of one role, project, fact, school or certification. The screen waits for
 * this answer, so the owner never reads a mark that the public page does not
 * follow yet. The mark of a role or a project hides what is under it too:
 * `publicBankOf` reads the marks of the parents, so a child keeps its own.
 */
export const markPrivateServer = serverChange(Bank.markPrivate, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const updatedAt = new Date(yield* Clock.currentTimeMillis);
      const mark = { private: input.private, updatedAt };
      if (input.record === 'role') {
        const role = yield* BankRepo.findRole(db, organizationId, input.id);
        return role
          ? [BankRepo.roleChange(yield* BankRepo.saveRole(db, { ...role, ...mark }))]
          : yield* refuse('not-found', missing.role);
      }
      if (input.record === 'project') {
        const project = yield* BankRepo.findProject(db, organizationId, input.id);
        return project
          ? [BankRepo.projectChange(yield* BankRepo.saveProject(db, { ...project, ...mark }))]
          : yield* refuse('not-found', missing.project);
      }
      if (input.record === 'education') {
        const school = yield* CredentialRepo.findEducation(db, organizationId, input.id);
        return school
          ? [
              CredentialRepo.educationChange(
                yield* CredentialRepo.saveEducation(db, { ...school, ...mark }),
              ),
            ]
          : yield* refuse('not-found', missing.education);
      }
      if (input.record === 'certification') {
        const certification = yield* CredentialRepo.findCertification(db, organizationId, input.id);
        return certification
          ? [
              CredentialRepo.certificationChange(
                yield* CredentialRepo.saveCertification(db, { ...certification, ...mark }),
              ),
            ]
          : yield* refuse('not-found', missing.certification);
      }
      const fact = yield* BankRepo.findFact(db, organizationId, input.id);
      return fact
        ? [BankRepo.factChange(yield* BankRepo.saveFact(db, { ...fact, ...mark }))]
        : yield* refuse('not-found', missing.fact);
    }),
});
