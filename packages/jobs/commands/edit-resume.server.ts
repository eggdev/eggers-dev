import { bankRecordsOf } from '@repo/bank/service/bank-records';
import { editResume, resumeLimits, resumeParts } from '@repo/jobs/contract/resume';
import { groundedLine } from '@repo/jobs/contract/resume-grounding';
import { findResume, resumeChange, saveResume } from '@repo/jobs/repo/resumes';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

export const editResumeServer = serverChange(editResume, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const current = yield* findResume(db, actor.organizationId, input.id);
      if (!current || current.state !== 'ready') {
        return yield* refuse('invalid-value', 'Wait for a resume before editing it.');
      }
      const bank = yield* bankRecordsOf(db, actor.organizationId);
      const facts = new Map(bank.facts.map((fact) => [fact.id, fact.text]));
      if (
        input.lines.length > resumeLimits.lines ||
        input.lines.some((line) => !groundedLine(line, facts))
      ) {
        return yield* refuse(
          'invalid-value',
          'Each line must quote a passage from a fact it names. Update the bank first to add new information.',
        );
      }
      const lines = [...input.lines].toSorted(
        (a, b) => resumeParts.indexOf(a.part) - resumeParts.indexOf(b.part),
      );
      return [
        resumeChange(
          yield* saveResume(db, {
            ...current,
            lines,
            updatedAt: new Date(yield* Clock.currentTimeMillis),
          }),
        ),
      ];
    }),
});
