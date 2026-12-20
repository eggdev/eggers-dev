import { findTechnologies } from '@repo/bank/contract/technologies';
import { fitProblemOf } from '@repo/jobs/contract/problems';
import { allAvoidTermsOf } from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import type { FitOutcome } from '@repo/jobs/jobs/rate-outcome';
import { companyHiringContextOf } from '@repo/jobs/repo/company-context';
import type { JobRow } from '@repo/jobs/repo/schema';
import { checkedFit, fitInstructions, postingPromptOf } from '@repo/jobs/service/fit';
import type { BankPrompt, BankRecords } from '@repo/jobs/service/fit';
import { decodeFitAnswer, fitAnswerSchema } from '@repo/jobs/service/fit-answer';
import {
  fullMatchOf,
  postingTextsOf,
  technologyMatchOf,
} from '@repo/jobs/service/fit-technologies';
import { studioGapsOf } from '@repo/jobs/service/level';
import { sanitizeCheckedFit, verifiedModelAlerts } from '@repo/jobs/service/prompt-guard';
import { postingSectionsOf } from '@repo/jobs/service/qualifications';
import { Model } from '@repo/model/service/model';
import { Database } from '@repo/sync/service/database';
import { Effect } from 'effect';

const answerTokens = 32_000;

function levelLineOf(studio: ReturnType<typeof studioGapsOf>): string {
  if (studio.level === 'match') {
    return "the posting's level matches the bank's roles.";
  }
  const gap = studio.gaps.find((item) => item.type === 'experience');
  return gap ? gap.text : 'the posting or the bank names no level to compare.';
}

/** Runs deep LLM analysis for one scrubbed job with company hiring context and checks claims. */
export function askDeepFit(params: {
  readonly organizationId: string;
  readonly bank: BankRecords;
  readonly bankVersion: string;
  readonly prompt: BankPrompt;
  readonly rawJob: JobRow;
  readonly scrubbedJob: JobRow;
  readonly preAlerts: ReadonlyArray<PromptAlert>;
  readonly at: Date;
}) {
  return Effect.gen(function* () {
    const model = yield* Model;
    const db = yield* Database;
    const hiringContext = yield* companyHiringContextOf(
      db,
      params.organizationId,
      params.scrubbedJob,
      params.at.getTime(),
    );
    const texts = postingTextsOf(params.scrubbedJob);
    const technologies = technologyMatchOf(findTechnologies(texts), params.bank);
    const sections = postingSectionsOf(params.scrubbedJob.posting);
    const studio = studioGapsOf(params.scrubbedJob, params.bank.roles, params.at);
    const answer = yield* model
      .ask({
        instructions: fitInstructions,
        context: params.prompt.context,
        question: postingPromptOf(params.scrubbedJob, {
          technologies,
          sections,
          level: levelLineOf(studio),
          hiringContext,
        }),
        schema: fitAnswerSchema,
        decode: decodeFitAnswer,
        maxTokens: answerTokens,
        effort: 'medium',
      })
      .pipe(Effect.result);
    const modelAlerts =
      answer._tag === 'Success'
        ? verifiedModelAlerts(answer.success.output.promptAlerts, params.scrubbedJob, params.rawJob)
        : [];
    const avoidTerms = allAvoidTermsOf([...params.preAlerts, ...modelAlerts]);
    const outcome: FitOutcome =
      answer._tag === 'Failure'
        ? { state: 'failed', problem: fitProblemOf(answer.failure.problem) }
        : {
            state: 'rated',
            depth: 'deep',
            confidence: 0,
            fit: sanitizeCheckedFit(
              checkedFit(
                answer.success.output,
                params.prompt,
                params.scrubbedJob.posting,
                fullMatchOf(
                  technologies,
                  answer.success.output.technologies ?? [],
                  texts,
                  params.bank,
                ),
                { sections, texts, level: studio.level, gaps: studio.gaps, hiringContext },
              ),
              avoidTerms,
            ),
            bankVersion: params.bankVersion,
          };
    return { outcome, modelAlerts };
  });
}
