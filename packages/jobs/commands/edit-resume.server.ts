import { editResume } from '@repo/jobs/contract/resume';
import { normalized } from '@repo/jobs/contract/resume-claims';
import { queueRun, resumeGroundingOf } from '@repo/jobs/jobs/write-resume';
import { findResume, resumeChange, saveResume } from '@repo/jobs/repo/resumes';
import { editedLine, judged } from '@repo/jobs/service/resume';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/**
 * Saves the owner's line, by its index, or adds one at the index past the
 * last line. The line meets the same check as a written one. A quote of a
 * fact it names is saved at once, citing the facts it quotes. A line whose
 * number, name or technology is not in its sources is refused with the
 * reason. Any other reworded line is saved as `checking`, and the model's
 * check runs after the commit. The other lines stay as they are.
 */
export const editResumeServer = serverChange(editResume, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const current = yield* findResume(db, actor.organizationId, input.id);
      const adding = input.index === current?.lines.length;
      const line = current?.lines[input.index];
      if (!current || current.state === 'writing' || !(line || adding)) {
        return yield* refuse('invalid-value', 'Wait for a resume before editing it.');
      }
      const factIds = [...new Set(input.factIds ?? line?.factIds)];
      const draft = { part: line?.part ?? 'Action', text: normalized(input.text), factIds };
      if (draft.text === '' || (factIds.length === 0 && draft.part !== 'Summary')) {
        return yield* refuse('invalid-value', 'A line needs text and the facts behind it.');
      }
      const { grounding } = yield* resumeGroundingOf(db, actor.organizationId, input.id);
      const verdict = judged(draft, grounding);
      if (verdict.kind === 'refused') {
        return yield* refuse(
          'invalid-value',
          `${verdict.reason} To add information, update the bank first.`,
        );
      }
      const saved = editedLine(verdict, grounding);
      if ('checking' in saved) {
        yield* queueRun(
          db,
          actor.organizationId,
          input.id,
          `resume-check:${actor.organizationId}:${input.id}:${input.at}`,
        );
      }
      return [
        resumeChange(
          yield* saveResume(db, {
            ...current,
            lines: adding
              ? [...current.lines, saved]
              : current.lines.map((other, at) => (at === input.index ? saved : other)),
            updatedAt: new Date(yield* Clock.currentTimeMillis),
          }),
        ),
      ];
    }),
});
