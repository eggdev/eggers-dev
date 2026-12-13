import type { LevelVerdict } from '@repo/jobs/contract/fit-checks';
import { jobsLimits } from '@repo/jobs/contract/jobs';
import type { Recommendation } from '@repo/jobs/contract/jobs';
import type { FitTechnology } from '@repo/jobs/repo/schema';

const applyAlignmentThreshold = 0.65;

export const clipText = (text: string, max: number): string => {
  const normalized = text.replaceAll(/\s+/gu, ' ').trim();
  return normalized.length <= max ? normalized : normalized.slice(0, max).trimEnd();
};

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const clampInt = (value: number, min: number, max: number): number =>
  Math.round(clamp(value, min, max));

export function recommendationOf(
  score: number,
  alignment: number,
  level: LevelVerdict | '',
): Recommendation {
  if (score >= 7 && alignment >= applyAlignmentThreshold && level !== 'under') {
    return 'Apply';
  }
  if (score >= 5) {
    return 'Maybe';
  }
  return 'Skip';
}

export function scoreOf(
  alignment: number,
  technologies: ReadonlyArray<FitTechnology>,
  level: LevelVerdict | '',
): number {
  let rawScore = Math.round(4 + alignment * 5);
  if (technologies.length >= 2) {
    const matched = technologies.filter((tech) => tech.count > 0).length;
    if (matched / technologies.length >= 0.5) {
      rawScore += 1;
    } else if (technologies.length >= 3 && matched === 0) {
      rawScore -= 1;
    }
  }
  return level === 'under' || level === 'over' ? rawScore - 1 : rawScore;
}

/** Builds a non-contradictory human summary for aligned or rejected triage results. */
export function triageSummaryOf(
  keep: boolean,
  confidence: number,
  alignment: number,
  familyLabel: string,
  altProb: number,
  technologies: ReadonlyArray<FitTechnology>,
): string {
  const matched = technologies.filter((tech) => tech.count > 0).length;
  const techClause =
    technologies.length > 0
      ? `; ${matched} of ${technologies.length} listed technologies match your bank`
      : '';
  let suffix = `has weak alignment (${Math.round(alignment * 100)}%) with your target direction (mixed with ${familyLabel})${techClause}. Run deep analysis if you want full qualification checks.`;
  if (keep) {
    suffix = `aligns with ${familyLabel}${techClause}. Run deep analysis for full qualification checks.`;
  } else if (altProb >= alignment) {
    suffix = `looks closer to ${familyLabel} than your target direction${techClause}. Run deep analysis if you want full qualification checks.`;
  }
  return clipText(`Quick screen (${confidence}% confidence): ${suffix}`, jobsLimits.fitSummary);
}
