import * as FitChecks from '@repo/jobs/contract/fit-checks';
import type { FitPoint } from '@repo/jobs/contract/fit-checks';
import * as Resume from '@repo/jobs/contract/resume';
import type { ResumeLine } from '@repo/jobs/contract/resume';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
import * as Resume2 from '@repo/jobs/service/resume';
import type { Grounding, ResumeProfile } from '@repo/jobs/service/resume';
import type { RoleBudget } from '@repo/jobs/service/resume-plan';

/**
 * The last guard of every backed point of the posting: the line that code
 * adds for a backed point no kept bullet answers, so no point the bank backs
 * is left off. The plan (`resume-plan.ts`) gives each backed point a slot
 * already; a slot refused twice falls back to its highest fact, which may
 * not be the point's. See docs/contributing/architecture/owner-gets-a-resume.md.
 */

/** What `coveredLines` may know of the plan. */
export type CoverOptions = {
  /** The facts of the plan's backfill slots: a bullet of these alone may give way to a backed point at the cap. */
  readonly backfill?: ReadonlySet<string>;
  /** The facts that no line may state, such as those of a role marked `omit`. */
  readonly omitted?: ReadonlySet<string>;
  /** The per-role bullet floors and ceilings from the plan, so coverage repair never starves an older role or overflows a role's cap. */
  readonly budgets?: ReadonlyArray<RoleBudget>;
  /** Each planned slot's fact IDs, so adding a missing fact from a refused slot replaces its fallback line in place. */
  readonly slotPeers?: ReadonlyArray<ReadonlyArray<string>>;
};

/** Index of a refused fallback line from the same planned slot that may be replaced without dropping another backed point. */
function sameSlotRefusedIndex(
  out: ReadonlyArray<ResumeLine>,
  candidateId: string,
  slotPeers: ReadonlyArray<ReadonlyArray<string>>,
  backed: ReadonlyArray<ReadonlyArray<string>>,
  answered: (ids: ReadonlyArray<string>, without?: ResumeLine) => boolean,
): number {
  return out.findIndex(
    (existing) =>
      existing.part !== 'Summary' &&
      existing.refused !== undefined &&
      slotPeers.some(
        (peerIds) =>
          peerIds.includes(candidateId) &&
          existing.factIds.length > 0 &&
          existing.factIds.every((id) => peerIds.includes(id)),
      ) &&
      backed.every((pointIds) => !answered(pointIds) || answered(pointIds, existing)),
  );
}

type Placement = {
  readonly out: ResumeLine[];
  readonly candidateId: string;
  readonly line: ResumeLine;
  readonly parent: string;
  readonly overRole: boolean;
  readonly bulletCount: number;
  readonly slotPeers: ReadonlyArray<ReadonlyArray<string>>;
  readonly backed: ReadonlyArray<ReadonlyArray<string>>;
  readonly answered: (ids: ReadonlyArray<string>, without?: ResumeLine) => boolean;
  readonly spare: (replacingParent: string, onlyParent?: string) => number;
};

/** Places a coverage line in place of a refused same-slot peer, a spare backfill line, or at the end when room remains. */
function placeCoveredLine(step: Placement): boolean {
  const {
    out,
    candidateId,
    line,
    parent,
    overRole,
    bulletCount,
    slotPeers,
    backed,
    answered,
    spare,
  } = step;
  const replacePeer = () => {
    const peerAt = sameSlotRefusedIndex(out, candidateId, slotPeers, backed, answered);
    if (peerAt >= 0) {
      out.splice(peerAt, 1, line);
      return true;
    }
    return false;
  };
  if (overRole) {
    if (replacePeer()) {
      return true;
    }
    const sameRoleSpare = spare(parent, parent);
    if (sameRoleSpare >= 0) {
      out.splice(sameRoleSpare, 1);
      out.push(line);
      return true;
    }
    return false;
  }
  if (bulletCount < Resume.resumeLimits.lines) {
    out.push(line);
    return true;
  }
  if (replacePeer()) {
    return true;
  }
  const sameRoleAtCap = parent ? spare(parent, parent) : -1;
  const at = sameRoleAtCap >= 0 ? sameRoleAtCap : spare(parent);
  if (at >= 0) {
    out.splice(at, 1);
    out.push(line);
    return true;
  }
  return false;
}

/**
 * The stored lines, with a bullet for each backed point that no bullet
 * answers: a point is backed when the rating found it, and a bullet answers
 * it when the bullet cites one of its facts. A Summary line does not count:
 * it sits under no role, and feeds neither Experience nor Skills. The added
 * line is the point's strongest fact that the bank still holds and no
 * omitted role keeps, as the owner wrote it, through the fallback of a
 * refused line, so it states nothing new and needs no check. It is added by
 * the fact, even when another line holds the same sentence from another
 * fact. The bullets stay within `resumeLimits.lines`: at the cap, the added
 * line takes the place of the last backfill bullet that answers no point
 * alone, or the point stays open. An adjacent or missing point gets no line
 * here, and a caller passes no points from a rating whose bank has changed
 * since.
 */
export function coveredLines(
  lines: ReadonlyArray<ResumeLine>,
  points: ReadonlyArray<FitPoint>,
  grounding: Grounding,
  profile: ResumeProfile,
  options: CoverOptions = {},
): ReadonlyArray<ResumeLine> {
  const out = [...lines];
  const omitted = options.omitted ?? new Set<string>();
  const backfill = options.backfill ?? new Set<string>();
  const budgets = new Map((options.budgets ?? []).map((budget) => [budget.parent, budget]));
  const slotPeers = options.slotPeers ?? [];
  const backed = points.flatMap((point) => {
    const ids = point.factIds.filter((id) => !omitted.has(id) && grounding.factTexts.has(id));
    return point.status === 'found' && ids.length > 0 ? [ids] : [];
  });
  const bullets = () => out.filter((line) => line.part !== 'Summary');
  const parentOf = (factIds: ReadonlyArray<string>) => [...grounding.parentsOf(factIds)][0] ?? '';
  const countOf = (parent: string) =>
    parent ? bullets().filter((line) => parentOf(line.factIds) === parent).length : 0;
  const ceilingOf = (parent: string) => {
    const budget = budgets.get(parent);
    return budget ? (budget.ceiling ?? budget.max) : Resume.resumeLimits.lines;
  };
  const floorOf = (parent: string) => budgets.get(parent)?.min ?? 0;
  const answered = (ids: ReadonlyArray<string>, without?: ResumeLine) =>
    out.some(
      (line) =>
        line !== without && line.part !== 'Summary' && line.factIds.some((id) => ids.includes(id)),
    );
  /** The last backfill bullet whose leaving opens no backed point and drops no role below its minimum after replacement. */
  const spare = (replacingParent: string, onlyParent?: string) =>
    out.findLastIndex((line) => {
      if (
        line.part === 'Summary' ||
        line.factIds.length === 0 ||
        !line.factIds.every((id) => backfill.has(id))
      ) {
        return false;
      }
      const parent = parentOf(line.factIds);
      if (onlyParent !== undefined && parent !== onlyParent) {
        return false;
      }
      const after = countOf(parent) - 1 + (parent === replacingParent ? 1 : 0);
      if (budgets.size > 0 && parent && after < Math.max(1, floorOf(parent))) {
        return false;
      }
      return backed.every((ids) => !answered(ids) || answered(ids, line));
    });
  for (const ids of backed) {
    if (answered(ids)) {
      continue;
    }
    const ordered = FitChecks.strongestFirst(ids, (id) => grounding.factTexts.get(id));
    const preferred =
      budgets.size > 0
        ? [
            ...ordered.filter((id) => {
              const parent = parentOf([id]);
              return countOf(parent) < ceilingOf(parent);
            }),
            ...ordered.filter((id) => {
              const parent = parentOf([id]);
              return countOf(parent) >= ceilingOf(parent);
            }),
          ]
        : ordered;
    // Try each preferred candidate in order until one fits within role ceilings and the 24-bullet cap.
    for (const candidateId of preferred) {
      const fact = Resume2.fallbackOf(
        { part: 'Action', text: '', factIds: [candidateId] },
        grounding,
        profile,
        new Set(),
      );
      if (!fact) {
        continue;
      }
      const part = /\p{N}/u.test(fact.text) ? 'Result' : 'Action';
      const line: ResumeLine = {
        ...fact,
        part,
        basis: ResumeGrounding.basisOf(grounding.sourcesOf(fact) ?? []),
      };
      const parent = parentOf(fact.factIds);
      const overRole = budgets.size > 0 && parent !== '' && countOf(parent) >= ceilingOf(parent);
      if (
        placeCoveredLine({
          out,
          candidateId,
          line,
          parent,
          overRole,
          bulletCount: bullets().length,
          slotPeers,
          backed,
          answered,
          spare,
        })
      ) {
        break;
      }
    }
  }
  return out;
}
