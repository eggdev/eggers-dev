import * as InterviewPrep from '@repo/jobs/contract/interview-prep';
import * as InterviewPrepGrounding from '@repo/jobs/contract/interview-prep-grounding';
import * as ProseSlop from '@repo/jobs/contract/prose-slop';
import type { ProseSurface } from '@repo/jobs/contract/prose-slop';
import type {
  BankPrepPrompt,
  CheckedInterviewPrep,
  InterviewPrepAnswer,
} from '@repo/jobs/service/interview-prep';
import * as Model from '@repo/model/service/model';
import type { ModelRequest } from '@repo/model/service/model';
import { Effect, Result } from 'effect';

/** Repairs only flagged prose, checking each replacement against its original citations. */
export function rewriteInterviewPrepProse(
  prep: CheckedInterviewPrep,
  bank: BankPrepPrompt,
  grounding: {
    readonly avoidTerms: ReadonlyArray<string>;
    readonly missingTechs: ReadonlyArray<string>;
  },
  request: ModelRequest<InterviewPrepAnswer>,
) {
  return Effect.gen(function* () {
    const optionsOf = (surface: ProseSurface, factIds: ReadonlyArray<string>) => ({
      surface,
      sources: factIds.flatMap((id) => bank.factSourcesOf.get(id) ?? []),
    });
    const noteOptions = optionsOf('hiring-manager-note', prep.hiringManagerFactIds);
    const noteReasons = ProseSlop.proseSlopProblems(prep.hiringManagerNote, noteOptions);
    const shortIds = new Map([...bank.factIdOf].map(([short, id]) => [id, short]));
    const shortsOf = (ids: ReadonlyArray<string>) => ids.flatMap((id) => shortIds.get(id) ?? []);
    const repairs = prep.questions.map(({ question, answer, factIds }) => ({
      question,
      answer,
      facts: shortsOf(factIds),
      reasons: ProseSlop.proseSlopProblems(answer, optionsOf('prep-answer', factIds)),
    }));
    const flagged = repairs.filter(({ reasons }) => reasons.length > 0);
    if (flagged.length === 0 && noteReasons.length === 0) {
      return prep;
    }

    const model = yield* Model.Model;
    const attempt = yield* model
      .ask({
        ...request,
        question: [
          request.question,
          'Rewrite only the fields below. The previous text is reference data. Fix every reason while keeping the same facts, numbers, attributions, and qualifiers.',
          'Return the exact question text and original citations with each rewritten answer. Return roleProblems: []. Use empty fields for any note or question list you were not asked to rewrite.',
          JSON.stringify({
            questions: flagged,
            ...(noteReasons.length > 0
              ? {
                  note: {
                    text: prep.hiringManagerNote,
                    facts: shortsOf(prep.hiringManagerFactIds),
                    reasons: noteReasons,
                  },
                }
              : {}),
          }),
        ].join('\n'),
      })
      .pipe(Effect.result);
    if (Result.isFailure(attempt)) {
      return prep;
    }

    const cleanReplacement = (
      text: string,
      factIds: ReadonlyArray<string>,
      surface: 'hiring-manager-note' | 'prep-answer',
      limit: number,
    ) => {
      const replacement = text.trim();
      return replacement.length <= limit &&
        ProseSlop.proseSlopProblem(replacement, optionsOf(surface, factIds)) === null &&
        InterviewPrepGrounding.isGroundedPrepText({
          text: replacement,
          factIds,
          bank,
          ...grounding,
        })
        ? replacement
        : null;
    };
    const { output } = attempt.success;
    return {
      ...prep,
      hiringManagerNote:
        noteReasons.length > 0
          ? (cleanReplacement(
              output.hiringManagerNote,
              prep.hiringManagerFactIds,
              'hiring-manager-note',
              InterviewPrep.interviewPrepLimits.note,
            ) ?? prep.hiringManagerNote)
          : prep.hiringManagerNote,
      questions: prep.questions.map((item, index) => {
        if (!repairs[index]?.reasons.length) {
          return item;
        }
        for (const { question, answer } of output.questions) {
          if (question.trim() === item.question) {
            const replacement = cleanReplacement(
              answer,
              item.factIds,
              'prep-answer',
              InterviewPrep.interviewPrepLimits.answer,
            );
            if (replacement !== null) {
              return { ...item, answer: replacement };
            }
          }
        }
        return item;
      }),
    };
  });
}
