import { bankRecordsOf } from '@repo/bank/service/bank-records';
import { editResume } from '@repo/jobs/contract/resume';
import { citedLine } from '@repo/jobs/contract/resume-grounding';
import { findResume, resumeChange, saveResume } from '@repo/jobs/repo/resumes';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/**
 * Changes the text of one line. The new text must start a sentence of a
 * fact the line cites, so an edit only shortens what the bank says; citations
 * that no longer hold the text are dropped. The other lines stay as they are.
 */
export const editResumeServer = serverChange(editResume, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const current = yield* findResume(db, actor.organizationId, input.id);
      const line = current?.lines[input.index];
      if (!current || current.state === 'writing' || !line) {
        return yield* refuse('invalid-value', 'Wait for a resume before editing it.');
      }
      const bank = yield* bankRecordsOf(db, actor.organizationId);
      const facts = new Map(bank.facts.map((fact) => [fact.id, fact.text]));
      const edited = citedLine({ ...line, text: input.text }, facts, 'prefix');
      if (!edited) {
        return yield* refuse(
          'invalid-value',
          'Keep the start of a sentence from a fact this line cites. To add information, update the bank first.',
        );
      }
      return [
        resumeChange(
          yield* saveResume(db, {
            ...current,
            lines: current.lines.map((other, at) => (at === input.index ? edited : other)),
            updatedAt: new Date(yield* Clock.currentTimeMillis),
          }),
        ),
      ];
    }),
});
