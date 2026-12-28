import * as InterviewPrep from '@repo/jobs/contract/interview-prep';
import * as InterviewPrepGrounding from '@repo/jobs/contract/interview-prep-grounding';
import * as PrepGroundingLex from '@repo/jobs/contract/prep-grounding-lex';
import * as PromptRules from '@repo/jobs/contract/prompt-rules';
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
    readonly postingSources: ReadonlyArray<string>;
  },
  request: ModelRequest<InterviewPrepAnswer>,
) {
  return Effect.gen(function* () {
    const optionsOf = (surface: ProseSurface, factIds: ReadonlyArray<string>) => ({
      surface,
      sources: factIds.flatMap((id) => bank.factSourcesOf.get(id) ?? []),
    });
    const askOptions: { readonly surface: ProseSurface; readonly sources: ReadonlyArray<string> } =
      {
        surface: 'prep-question-to-ask',
        sources: grounding.postingSources,
      };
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
    const askRepairs = prep.questionsToAsk.map(({ question, why }) => ({
      question,
      why,
      reasons: [
        ...ProseSlop.proseSlopProblems(question, askOptions),
        ...ProseSlop.proseSlopProblems(why, askOptions),
      ],
    }));
    const flagged = repairs.filter(({ reasons }) => reasons.length > 0);
    const flaggedAsks = askRepairs.filter(({ reasons }) => reasons.length > 0);
    if (flagged.length === 0 && flaggedAsks.length === 0 && noteReasons.length === 0) {
      return prep;
    }

    const model = yield* Model.Model;
    const attempt = yield* model
      .ask({
        ...request,
        question: [
          request.question,
          'Rewrite only the fields below. The previous text is reference data. Fix every reason while keeping the same facts, numbers, attributions, and qualifiers.',
          'Return the exact question text and original citations with each rewritten answer. Return roleProblems: []. For flagged questionsToAsk, return rewritten entries in the same order in questionsToAsk. Use empty fields for any note or list you were not asked to rewrite.',
          JSON.stringify({
            questions: flagged,
            ...(flaggedAsks.length > 0 ? { questionsToAsk: flaggedAsks } : {}),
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
          avoidTerms: grounding.avoidTerms,
          missingTechs: grounding.missingTechs,
        })
        ? replacement
        : null;
    };
    const postingNumbers = new Set(grounding.postingSources.flatMap(PrepGroundingLex.numbersIn));
    const cleanAskReplacement = (entry: { readonly question: string; readonly why: string }) => {
      const question = entry.question.trim();
      const why = entry.why.trim();
      const ok =
        question.length > 0 &&
        why.length > 0 &&
        question.length <= InterviewPrep.interviewPrepLimits.question &&
        why.length <= InterviewPrep.interviewPrepLimits.gap &&
        PromptRules.isCleanFitText(question, grounding.avoidTerms) &&
        PromptRules.isCleanFitText(why, grounding.avoidTerms) &&
        PrepGroundingLex.numbersIn(question).every((n) => postingNumbers.has(n)) &&
        PrepGroundingLex.numbersIn(why).every((n) => postingNumbers.has(n)) &&
        ProseSlop.proseSlopProblem(question, askOptions) === null &&
        ProseSlop.proseSlopProblem(why, askOptions) === null;
      return ok ? { question, why } : null;
    };

    const { output } = attempt.success;
    const outputAsks = output.questionsToAsk ?? [];
    let flaggedAskCursor = 0;
    const matchFullAskOrder = outputAsks.length === prep.questionsToAsk.length;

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
      questionsToAsk: prep.questionsToAsk.map((item, index) => {
        if (!askRepairs[index]?.reasons.length) {
          return item;
        }
        const candidate = matchFullAskOrder ? outputAsks[index] : outputAsks[flaggedAskCursor];
        flaggedAskCursor += 1;
        if (!candidate) {
          return item;
        }
        return cleanAskReplacement(candidate) ?? item;
      }),
    };
  });
}
