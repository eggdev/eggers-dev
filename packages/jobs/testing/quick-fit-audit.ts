import * as Technologies from '@repo/bank/contract/technologies';
import type { Recommendation } from '@repo/jobs/contract/jobs';
import type { BankRecords } from '@repo/jobs/service/fit';
import * as FitTechnologies from '@repo/jobs/service/fit-technologies';
import * as Level from '@repo/jobs/service/level';
import * as Qualifications from '@repo/jobs/service/qualifications';
import * as Triage from '@repo/jobs/service/triage';
import * as TriageScoring from '@repo/jobs/service/triage-scoring';
import type { TriagePreferences } from '@repo/jobs/service/triage-scoring';
import type { DecisionResult } from '@repo/model/service/decision-model';

export type AuditSamplePosting = {
  readonly id: string;
  readonly company: string;
  readonly title: string;
  readonly posting: string;
  readonly alignment: number;
  readonly confidence: number;
};

type AuditJobDiff = {
  readonly id: string;
  readonly company: string;
  readonly title: string;
  readonly legacyScore: number;
  readonly legacyRecommendation: Recommendation;
  readonly newScore: number;
  readonly newRecommendation: Recommendation;
  readonly qualCap: number;
  readonly requiredTotal: number;
  readonly requiredFound: number;
  readonly requiredMissing: number;
  readonly deepTechs: ReadonlyArray<string>;
  readonly mentionOnlyTechs: ReadonlyArray<string>;
  readonly missingTechs: ReadonlyArray<string>;
  readonly scoreChanged: boolean;
  readonly recommendationChanged: boolean;
};

export type QuickFitAuditReport = {
  readonly total: number;
  readonly legacyHighCount: number;
  readonly legacyApplyCount: number;
  readonly highScoreDroppedCount: number;
  readonly highCappedByMissingRequiredCount: number;
  readonly applyDowngradedCount: number;
  readonly newHighCount: number;
  readonly rows: ReadonlyArray<AuditJobDiff>;
};

/** Reproduces the pre-fix mention-count quick score for side-by-side audit comparison. */
function legacyQuickVerdictOf(
  alignment: number,
  posting: { readonly title: string; readonly posting: string },
  bank: BankRecords,
  at: Date,
  preferences?: TriagePreferences,
): { readonly score: number; readonly recommendation: Recommendation } {
  const technologies = FitTechnologies.technologyMatchOf(
    Technologies.findTechnologies(FitTechnologies.postingTextsOf(posting)),
    bank,
  );
  const studio = Level.studioGapsOf(posting, bank.roles, at);
  const direction = TriageScoring.directionAdjustmentsOf(posting, preferences);
  let raw = Math.round(4 + alignment * 5);
  if (technologies.length >= 2) {
    const matched = technologies.filter((tech) => tech.count > 0).length;
    if (matched / technologies.length >= 0.5) {
      raw += 1;
    } else if (technologies.length >= 3 && matched === 0) {
      raw -= 1;
    }
  }
  const adjusted =
    (studio.level === 'under' || studio.level === 'over' ? raw - 1 : raw) + direction.delta;
  const score = TriageScoring.clampInt(adjusted, 1, 9);
  let recommendation: Recommendation = 'Skip';
  if (!direction.conflict && score >= 7 && alignment >= 0.65 && studio.level !== 'under') {
    recommendation = 'Apply';
  } else if (score >= 5) {
    recommendation = 'Maybe';
  }
  return { score, recommendation };
}

function decisionOf(alignment: number, confidence: number): DecisionResult {
  const clamped = TriageScoring.clamp(alignment, 0, 1);
  return {
    model: 'audit',
    usage: { inputTokens: 0, outputTokens: 0 },
    answers: {
      job_family: {
        type: 'choice',
        choice: clamped >= 0.5 ? 'software_engineering' : 'other',
        probabilities: { software_engineering: clamped, other: 1 - clamped },
        confidence,
        answerConfidence: confidence,
      },
    },
  };
}

/**
 * Samples quick-screened postings and compares legacy mention-count scoring
 * against honest quick scoring and deep required-qualification cap rules.
 */
export function auditQuickFitSample(
  samples: ReadonlyArray<AuditSamplePosting>,
  bank: BankRecords,
  at: Date,
  preferences?: TriagePreferences,
): QuickFitAuditReport {
  const targets = new Set<Triage.JobFamily>(['software_engineering']);
  const rows: AuditJobDiff[] = samples.map((sample) => {
    const legacy = legacyQuickVerdictOf(sample.alignment, sample, bank, at, preferences);
    const verdict = Triage.evaluateTriage(
      decisionOf(sample.alignment, sample.confidence),
      targets,
      sample,
      bank,
      at,
      preferences,
    );
    const evidence = FitTechnologies.technologyEvidenceOf(verdict.technologies, bank, at);
    const qualCap = Qualifications.scoreCapOf(verdict.qualifications);
    const required = verdict.qualifications.filter((item) => item.kind === 'required');
    return {
      id: sample.id,
      company: sample.company,
      title: sample.title,
      legacyScore: legacy.score,
      legacyRecommendation: legacy.recommendation,
      newScore: verdict.score,
      newRecommendation: verdict.recommendation,
      qualCap,
      requiredTotal: required.length,
      requiredFound: required.filter((item) => item.status === 'found').length,
      requiredMissing: required.filter((item) => item.status === 'missing').length,
      deepTechs: evidence.filter((item) => item.level === 'deep').map((item) => item.name),
      mentionOnlyTechs: evidence
        .filter((item) => item.level === 'mention')
        .map((item) => item.name),
      missingTechs: evidence.filter((item) => item.level === 'missing').map((item) => item.name),
      scoreChanged: verdict.score !== legacy.score,
      recommendationChanged: verdict.recommendation !== legacy.recommendation,
    };
  });

  const legacyHigh = rows.filter((row) => row.legacyScore >= 8);
  return {
    total: rows.length,
    legacyHighCount: legacyHigh.length,
    legacyApplyCount: rows.filter((row) => row.legacyRecommendation === 'Apply').length,
    highScoreDroppedCount: legacyHigh.filter((row) => row.newScore < row.legacyScore).length,
    highCappedByMissingRequiredCount: legacyHigh.filter((row) => row.qualCap < 10).length,
    applyDowngradedCount: rows.filter(
      (row) => row.legacyRecommendation === 'Apply' && row.newRecommendation !== 'Apply',
    ).length,
    newHighCount: rows.filter((row) => row.newScore >= 8).length,
    rows,
  };
}
