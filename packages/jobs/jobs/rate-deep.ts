import * as Technologies from '@repo/bank/contract/technologies';
import * as Problems from '@repo/jobs/contract/problems';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import type { FitOutcome } from '@repo/jobs/jobs/rate-outcome';
import { companyHiringContextOf } from '@repo/jobs/repo/company-context';
import type { JobRow } from '@repo/jobs/repo/rows-jobs';
import * as Fit from '@repo/jobs/service/fit';
import type { BankPrompt, BankRecords } from '@repo/jobs/service/fit';
import * as FitAnswer from '@repo/jobs/service/fit-answer';
import * as FitTechnologies from '@repo/jobs/service/fit-technologies';
import * as Level from '@repo/jobs/service/level';
import * as PromptGuardModule from '@repo/jobs/service/prompt-guard';
import * as Qualifications from '@repo/jobs/service/qualifications';
import * as ModelModule from '@repo/model/service/model';
import * as DatabaseModule from '@repo/sync/service/database';
import { Effect, Result } from 'effect';

const answerTokens = 32_000;

function levelLineOf(studio: ReturnType<typeof Level.studioGapsOf>): string {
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
    const model = yield* ModelModule.Model;
    const db = yield* DatabaseModule.Database;
    const hiringContext = yield* companyHiringContextOf(
      db,
      params.organizationId,
      params.scrubbedJob,
      params.at.getTime(),
    );
    const texts = FitTechnologies.postingTextsOf(params.scrubbedJob);
    const technologies = FitTechnologies.technologyMatchOf(
      Technologies.findTechnologies(texts),
      params.bank,
    );
    const sections = Qualifications.postingSectionsOf(params.scrubbedJob.posting);
    const studio = Level.studioGapsOf(params.scrubbedJob, params.bank.roles, params.at);
    const answer = yield* model
      .ask({
        instructions: Fit.fitInstructions,
        context: params.prompt.context,
        question: Fit.postingPromptOf(params.scrubbedJob, {
          technologies,
          sections,
          level: levelLineOf(studio),
          hiringContext,
        }),
        schema: FitAnswer.fitAnswerSchema,
        decode: FitAnswer.decodeFitAnswer,
        maxTokens: answerTokens,
        effort: 'medium',
      })
      .pipe(Effect.result);
    const modelAlerts = Result.isSuccess(answer)
      ? PromptGuardModule.verifiedModelAlerts(
          answer.success.output.promptAlerts,
          params.scrubbedJob,
          params.rawJob,
        )
      : [];
    const avoidTerms = PromptGuard.allAvoidTermsOf([...params.preAlerts, ...modelAlerts]);
    const outcome: FitOutcome = Result.isFailure(answer)
      ? { state: 'failed', problem: Problems.fitProblemOf(answer.failure.problem) }
      : {
          state: 'rated',
          depth: 'deep',
          confidence: 0,
          fit: PromptGuardModule.sanitizeCheckedFit(
            Fit.checkedFit(
              answer.success.output,
              params.prompt,
              params.scrubbedJob.posting,
              FitTechnologies.fullMatchOf(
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
