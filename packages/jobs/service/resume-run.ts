import { fitProblemOf } from '@repo/jobs/contract/problems';
import type { FitProblem } from '@repo/jobs/contract/problems';
import type { ResumeLine } from '@repo/jobs/contract/resume';
import type { BankRecords } from '@repo/jobs/service/fit';
import {
  checkAnswerSchema,
  checkInstructions,
  checkQuestionOf,
  decodeCheckAnswer,
  fallbackOf,
  generalResumeInstructions,
  resumeInstructions,
  storedLines,
  verdictsOf,
} from '@repo/jobs/service/resume';
import type { Draft, Grounding, Judged, ResumeProfile } from '@repo/jobs/service/resume';
import { factKeyOf, reusableBaseline } from '@repo/jobs/service/resume-baseline';
import { capSummaryWords, judge, pastSummary, wordCount } from '@repo/jobs/service/resume-judge';
import type { PlannedSlot, ResumePlan } from '@repo/jobs/service/resume-plan';
import {
  decodeSlotAnswer,
  decodeSummaryAnswer,
  projectHeaderOf,
  roleHeaderOf,
  slotAnswerSchema,
  slotDraftsOf,
  slotQuestionOf,
  summaryAnswerSchema,
  summaryEntriesOf,
  summaryInstructionsOf,
  summaryQuestionOf,
  writerGroupsOf,
} from '@repo/jobs/service/resume-slots';
import type { SummaryDraft, SummaryPrompt, TargetJob } from '@repo/jobs/service/resume-slots';
import { Model } from '@repo/model/service/model';
import { Effect } from 'effect';

/**
 * The model calls of a resume, after the plan: the writer's calls, one for
 * each group of slots and all at once, the model's check, one rewrite of the
 * refused slots, then the summary from the kept bullets, with its own check
 * and rewrite. See docs/contributing/architecture/owner-gets-a-resume.md.
 */

/** The room the model has for its thinking and its answer, and for its check of the lines. */
const writerTokens = 16_000;
const checkTokens = 16_000;

/** The refusal of a line that the model's check could not read, which a rewrite cannot fix. */
const notChecked = 'The studio could not check this line.';

/**
 * The model's check of the reworded lines, as a function that gives the
 * reason it refuses one, or null. A model that cannot answer refuses each
 * one, so its fact as written takes its place.
 */
export const refusalsOf = (rewords: ReadonlyArray<Judged>) =>
  Effect.gen(function* () {
    if (rewords.length === 0) {
      return (_line: Judged): string | null => null;
    }
    const model = yield* Model;
    const result = yield* model
      .ask({
        instructions: checkInstructions,
        context: '',
        question: checkQuestionOf(
          rewords.map((line) => ({
            text: line.draft.text,
            sources: line.kind === 'refused' ? [] : line.sources,
          })),
        ),
        schema: checkAnswerSchema,
        decode: decodeCheckAnswer,
        maxTokens: checkTokens,
        effort: 'low',
      })
      .pipe(Effect.result);
    const verdict =
      result._tag === 'Failure'
        ? () => notChecked
        : verdictsOf(result.success.output, rewords.length);
    return (line: Judged): string | null => verdict(rewords.indexOf(line) + 1);
  });

/** One line under the check: its verdict and the reason it is refused, or null. */
type Checked = { readonly verdict: Judged; readonly reason: string | null };

/** Each draft through the rules, then one model check of the reworded ones. */
const checkAll = (
  drafts: ReadonlyArray<Draft>,
  grounding: Grounding,
  over: ReadonlyArray<string | null> = [],
  avoidTerms: ReadonlyArray<string> = [],
) =>
  Effect.gen(function* () {
    const verdicts = drafts.map((draft, at) =>
      judge(draft, grounding, over[at] ?? null, avoidTerms),
    );
    const refusalOf = yield* refusalsOf(verdicts.filter((verdict) => verdict.kind === 'reword'));
    return verdicts.map((verdict): Checked => {
      if (verdict.kind === 'refused') {
        return { verdict, reason: verdict.reason };
      }
      return { verdict, reason: verdict.kind === 'reword' ? refusalOf(verdict) : null };
    });
  });

/** Whether one rewrite with its reason may fix a refused line. */
const fixable = (line: Checked) => line.reason !== null && line.reason !== notChecked;

/** The stored lines of checked lines: each kept one, and in place of a refused one, its fallback. */
const storedOf = (lines: ReadonlyArray<Checked>, grounding: Grounding, profile: ResumeProfile) => {
  const reasons = new Map(lines.map((line) => [line.verdict, line.reason]));
  return storedLines(
    lines.map((line) => line.verdict),
    (verdict) => reasons.get(verdict) ?? null,
    grounding,
    profile,
  );
};

/** The bullets of a run, or the problem of a run whose every writer call failed. */
type Written = { readonly problem: FitProblem; readonly lines: ReadonlyArray<ResumeLine> };

/** What the writer's calls read besides the plan. */
export type WriteContext = {
  readonly bank: BankRecords;
  readonly job: TargetJob | null;
  readonly vocabulary: ReadonlyArray<string>;
  readonly grounding: Grounding;
  readonly profile: ResumeProfile;
  readonly avoidTerms?: ReadonlyArray<string>;
  readonly baselineLines?: ReadonlyMap<string, ResumeLine>;
};

/**
 * The bullets of a plan, in its order. A daily measure goes in as its fact,
 * whole. Every other slot goes to its group's writer call. A slot whose line
 * is refused, by the rules, its length or the model's check, or that the
 * writer skipped, gets one rewrite in one call for all of them, with its
 * reason, and the check again. A slot still refused becomes its highest fact
 * as written, with the refusal; a slot whose call failed becomes it with
 * none. When every writer call fails, the run fails with the model's problem.
 */
export const writtenBullets = (plan: ResumePlan, context: WriteContext) =>
  Effect.gen(function* () {
    const model = yield* Model;
    const { bank, grounding } = context;
    const roles = new Map(bank.roles.map((role) => [role.id, role]));
    const projects = new Map(bank.projects.map((project) => [project.id, project]));
    const ask = (
      slots: ReadonlyArray<PlannedSlot>,
      refusals: ReadonlyMap<string, { text: string; reason: string }> = new Map(),
    ) =>
      model
        .ask({
          instructions: context.job ? resumeInstructions : generalResumeInstructions,
          context: '',
          question: slotQuestionOf(
            context.job,
            context.profile,
            context.vocabulary,
            slots.map((slot) => {
              const role = roles.get(slot.roleId);
              const project = projects.get(slot.projectId);
              const refusal = refusals.get(slot.slotId);
              return {
                slot,
                role: role ? roleHeaderOf(role) : 'A project outside any employer',
                project: project ? projectHeaderOf(project) : slot.projectName,
                ...(refusal ? { refusal } : {}),
              };
            }),
            context.avoidTerms,
          ),
          schema: slotAnswerSchema(slots.map((slot) => slot.slotId)),
          decode: decodeSlotAnswer,
          maxTokens: writerTokens,
          effort: 'medium',
        })
        .pipe(
          Effect.map((answer) => slotDraftsOf(answer.output, slots)),
          Effect.result,
        );
    const reused = new Map<string, ResumeLine>();
    for (const slot of plan.slots) {
      const baseline = reusableBaseline(slot, context.baselineLines, context.vocabulary);
      if (baseline) {
        reused.set(slot.slotId, baseline);
      }
    }
    /** The fact of a slot as written, highest first: a quote, so no check needs it. */
    const asWritten = (slot: PlannedSlot): Draft => {
      const fact = fallbackOf(
        { part: 'Action', text: '', factIds: slot.factIds },
        grounding,
        context.profile,
        new Set(),
      );
      const text = fact?.text ?? '';
      return {
        part: /\p{N}/u.test(text) ? 'Result' : 'Action',
        text,
        factIds: fact?.factIds ?? slot.factIds,
      };
    };
    const groups = writerGroupsOf(plan.slots.filter((slot) => !reused.has(slot.slotId)));
    const answers =
      groups.length === 0
        ? []
        : yield* Effect.all(
            groups.map((group) => ask(group)),
            { concurrency: 'unbounded' },
          );
    const failure = answers.find((answer) => answer._tag === 'Failure');
    if (
      groups.length > 0 &&
      failure?._tag === 'Failure' &&
      answers.every((answer) => answer._tag === 'Failure')
    ) {
      return { problem: fitProblemOf(failure.failure.problem), lines: [] } satisfies Written;
    }
    const written = new Map<string, Draft>();
    const failed = new Set<string>();
    for (const [at, group] of groups.entries()) {
      const answer = answers[at];
      for (const slot of group) {
        const draft = answer?._tag === 'Success' ? answer.success.get(slot.slotId) : undefined;
        if (draft) {
          written.set(slot.slotId, draft);
        } else if (answer?._tag !== 'Success') {
          failed.add(slot.slotId);
        }
      }
    }
    const writable = plan.slots.filter((slot) => written.has(slot.slotId));
    const first = yield* checkAll(
      writable.flatMap((slot) => written.get(slot.slotId) ?? []),
      grounding,
      [],
      context.avoidTerms,
    );
    const lines = new Map(writable.map((slot, at) => [slot.slotId, first[at]]));
    const retry = plan.slots.filter((slot) => {
      const line = lines.get(slot.slotId);
      return (
        !slot.isDailyMeasure &&
        !reused.has(slot.slotId) &&
        !failed.has(slot.slotId) &&
        (!line || fixable(line))
      );
    });
    if (retry.length > 0) {
      const refusals = new Map(
        retry.map((slot) => {
          const line = lines.get(slot.slotId);
          return [
            slot.slotId,
            line
              ? { text: line.verdict.draft.text, reason: line.reason ?? '' }
              : { text: '(no line)', reason: 'No line was written for this slot.' },
          ];
        }),
      );
      const repaired = yield* ask(retry, refusals);
      if (repaired._tag === 'Success') {
        const again = retry.filter((slot) => repaired.success.has(slot.slotId));
        const checked = yield* checkAll(
          again.flatMap((slot) => repaired.success.get(slot.slotId) ?? []),
          grounding,
          [],
          context.avoidTerms,
        );
        for (const [at, slot] of again.entries()) {
          lines.set(slot.slotId, checked[at]);
        }
      }
    }
    const baselineFor = (slot: PlannedSlot) =>
      reused.get(slot.slotId) ?? context.baselineLines?.get(factKeyOf(slot.factIds));
    const toStore = plan.slots.filter((slot) => {
      if (reused.has(slot.slotId)) {
        return false;
      }
      const line = lines.get(slot.slotId);
      return (line !== undefined && line.reason === null) || !baselineFor(slot);
    });
    const checkedOut = storedOf(
      toStore.map((slot): Checked => {
        const line = lines.get(slot.slotId);
        if (!line) {
          return { verdict: judge(asWritten(slot), grounding), reason: null };
        }
        if (line.reason === null) {
          return line;
        }
        // Restore the slot's full ranked fact order so fallbackOf always picks its highest-ranked fact.
        return {
          ...line,
          verdict: { ...line.verdict, draft: { ...line.verdict.draft, factIds: slot.factIds } },
        };
      }),
      grounding,
      context.profile,
    );
    const storedBySlot = new Map(toStore.map((slot, at) => [slot.slotId, checkedOut[at]]));
    const finalLines = plan.slots.flatMap((slot) => {
      const picked = storedBySlot.get(slot.slotId) ?? baselineFor(slot);
      return picked ? [picked] : [];
    });
    return { problem: '', lines: finalLines } satisfies Written;
  });

/** Checks decoded summary entries, turning unknown bullet citations into repairable refusals. */
const checkSummaryEntries = (
  entries: ReadonlyArray<SummaryDraft>,
  grounding: Grounding,
  before = 0,
  avoidTerms: ReadonlyArray<string> = [],
) =>
  Effect.gen(function* () {
    const over = pastSummary(
      entries.map((entry) => entry.draft),
      before,
    );
    const verdicts = entries.map((entry, at): Judged =>
      entry.badBullet === null
        ? judge(entry.draft, grounding, over[at] ?? null, avoidTerms)
        : { draft: entry.draft, kind: 'refused', reason: entry.badBullet },
    );
    const refusalOf = yield* refusalsOf(verdicts.filter((verdict) => verdict.kind === 'reword'));
    return verdicts.map((verdict): Checked => {
      if (verdict.kind === 'refused') {
        return { verdict, reason: verdict.reason };
      }
      return { verdict, reason: verdict.kind === 'reword' ? refusalOf(verdict) : null };
    });
  });

/**
 * The summary, after the bullets: one call that reads the kept bullets, the
 * work history and the profile, the check of its sentences, and one rewrite
 * of the refused ones. A sentence still refused falls back to an unused
 * profile sentence within the word cap, or goes. A failed call writes no summary.
 */
export const writtenSummary = (
  prompt: Omit<SummaryPrompt, 'refusals'>,
  grounding: Grounding,
  profile: ResumeProfile,
) =>
  Effect.gen(function* () {
    const model = yield* Model;
    const ask = (refusals: SummaryPrompt['refusals'] = []) =>
      model
        .ask({
          instructions: summaryInstructionsOf(prompt.job === null),
          context: '',
          question: summaryQuestionOf({ ...prompt, refusals }),
          schema: summaryAnswerSchema,
          decode: decodeSummaryAnswer,
          maxTokens: writerTokens,
          effort: 'medium',
        })
        .pipe(
          Effect.map((answer) => summaryEntriesOf(answer.output, prompt.bullets)),
          Effect.result,
        );
    const answer = yield* ask();
    const none: ReadonlyArray<ResumeLine> = [];
    if (answer._tag === 'Failure') {
      return none;
    }
    const lines = yield* checkSummaryEntries(answer.success, grounding, 0, prompt.avoidTerms);
    const refused = lines.filter(fixable);
    if (refused.length === 0) {
      return capSummaryWords(storedOf(lines, grounding, profile));
    }
    const repaired = yield* ask(
      refused.map((line) => ({ text: line.verdict.draft.text, reason: line.reason ?? '' })),
    );
    if (repaired._tag === 'Failure' || repaired.success.length === 0) {
      return capSummaryWords(storedOf(lines, grounding, profile));
    }
    const rewritten = repaired.success.slice(0, refused.length);
    const kept = lines.filter((line) => !fixable(line));
    const before = kept.reduce((sum, line) => sum + wordCount(line.verdict.draft.text), 0);
    const checked = yield* checkSummaryEntries(rewritten, grounding, before, prompt.avoidTerms);
    const again = new Map(refused.map((line, at) => [line, checked[at] ?? line]));
    return capSummaryWords(
      storedOf(
        lines.map((line) => again.get(line) ?? line),
        grounding,
        profile,
      ),
    );
  });
