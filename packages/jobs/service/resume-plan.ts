import type { Role } from '@repo/bank/contract/bank';
import { isSideRole } from '@repo/bank/contract/role-kind';
import { bankTree, projectsIn } from '@repo/bank/contract/tree';
import type { FitPoint } from '@repo/jobs/contract/fit-checks';
import { resumeLimits } from '@repo/jobs/contract/resume';
import type { BankRecords } from '@repo/jobs/service/fit';
import { clustersOf, topicPenalty } from '@repo/jobs/service/resume-altitude';
import type { Cluster } from '@repo/jobs/service/resume-altitude';

/**
 * The plan of a resume, before any model call: which facts each bullet
 * states, under which role, and which points of the posting it answers. The
 * plan is plain code over the bank and the fit rating, so the same inputs give
 * the same plan, and a test proves each rule. The writer then words each
 * bullet from its slot's facts only, and code keeps the slot's fact IDs. See
 * docs/contributing/architecture/owner-gets-a-resume.md#the-plan.
 */

export type PlanBank = Pick<BankRecords, 'roles' | 'projects' | 'facts' | 'technologies'>;

/** What the plan reads of a rating besides its points: the projects behind the posting's technologies. */
export type PlanFit = {
  readonly technologies?: ReadonlyArray<{
    readonly count: number;
    readonly projectIds: ReadonlyArray<string>;
  }>;
};

/** Why a slot is on the resume: a role's flagship work, a point of the posting, or the role's story. */
type SlotReason = 'anchor' | 'point' | 'backfill';

/** One planned bullet: 1 to 3 facts of one project, the highest first. */
export type PlannedSlot = {
  readonly slotId: string;
  /** The role of the project, or '' for a project of no role. */
  readonly roleId: string;
  readonly projectId: string;
  readonly projectName: string;
  readonly factIds: ReadonlyArray<string>;
  readonly facts: ReadonlyArray<string>;
  /** The confirmed technologies of the project. */
  readonly technologies: ReadonlyArray<string>;
  /** A fact of the agent stats, which a bullet quotes whole. */
  readonly isDailyMeasure: boolean;
  /** The backed points of the posting that this slot's facts show. */
  readonly coveredPointTexts: ReadonlyArray<string>;
  /** The adjacent points: the slot's facts show work near them, not the point itself. */
  readonly adjacentPointTexts: ReadonlyArray<string>;
  readonly reason: SlotReason;
};

/** The bullets one role or project may hold: `role:<id>`, or `project:<id>` for a project of no role. */
export type RoleBudget = {
  readonly parent: string;
  readonly min: number;
  readonly max: number;
  /** The role's un-clamped bullet ceiling, so coverage repair respects role limits without blocking sparse roles. */
  readonly ceiling: number;
};

export type ResumePlan = {
  readonly slots: ReadonlyArray<PlannedSlot>;
  readonly budgets: ReadonlyArray<RoleBudget>;
};

type Unit = {
  readonly parent: string;
  readonly role: Role | null;
  readonly job: boolean;
  /** Its place among the jobs, newest first; side units come after every job. */
  rank: number;
  readonly clusters: Array<Cluster>;
  min: number;
  max: number;
  ceiling: number;
  used: number;
  tier1: boolean;
};

const monthOf = (value: string) => {
  const [, year, month] = /^(\d{4})-(\d{2})$/u.exec(value) ?? [];
  return year && month ? Number(year) * 12 + Number(month) - 1 : null;
};

/** The facts of each role the owner marked `omit`, which no line of a resume states. */
export function omittedFactIdsOf(bank: Pick<PlanBank, 'roles' | 'projects' | 'facts'>) {
  const omitted = new Set(
    bank.roles.filter((role) => role.resumeRole === 'omit').map((role) => role.id),
  );
  const projects = new Set(
    bank.projects.filter((project) => omitted.has(project.roleId)).map((project) => project.id),
  );
  return new Set(bank.facts.filter((fact) => projects.has(fact.projectId)).map((fact) => fact.id));
}

/**
 * The budget of a job by its mark, or by its tenure and recency when it has
 * none: a primary role 4 to 5, a concurrent one 3 to 4, an early one 1, a
 * foundational one of two years or more 2 to 3, a shorter one 1 to 2. An
 * unmarked role of 18 months or more that ended within 30 months of the
 * latest role counts as primary.
 */
function jobBudget(role: Role, latestEnd: number, now: number) {
  const tag = role.resumeRole ?? '';
  const start = monthOf(role.start);
  const end = monthOf(role.end) ?? now;
  const tenure = start === null ? 0 : end - start;
  if (tag === 'early') {
    return { min: 1, max: 1, tier1: false };
  }
  if (tag === 'concurrent') {
    return { min: 3, max: 4, tier1: true };
  }
  if (tag === 'primary' || (tenure >= 18 && latestEnd - end <= 30)) {
    return { min: 4, max: 5, tier1: true };
  }
  return tenure >= 24 ? { min: 2, max: 3, tier1: false } : { min: 1, max: 2, tier1: false };
}

function scaleMinimums(all: ReadonlyArray<Unit>): void {
  const floor = all.reduce((sum, unit) => sum + unit.min, 0);
  if (floor <= resumeLimits.lines) {
    return;
  }
  const want = new Map(all.map((unit) => [unit, unit.min]));
  let remaining: number = resumeLimits.lines;
  for (const unit of all) {
    if (unit.min === 0) {
      continue;
    }
    unit.min = remaining > 0 ? 1 : 0;
    remaining = Math.max(0, remaining - unit.min);
  }
  const extraWant = all.reduce(
    (sum, unit) => sum + Math.max(0, (want.get(unit) ?? 0) - unit.min),
    0,
  );
  if (remaining === 0 || extraWant === 0) {
    return;
  }
  const pool = remaining;
  for (const unit of all) {
    const extra = Math.max(0, (want.get(unit) ?? 0) - unit.min);
    if (extra === 0 || remaining === 0) {
      continue;
    }
    const add = Math.min(extra, remaining, Math.floor((extra * pool) / extraWant));
    unit.min += add;
    remaining -= add;
  }
}

/** The units of the plan, in the bank's order, each with its clusters and budget. */
function unitsOf(bank: PlanBank, asOf: string): Array<Unit> {
  const tree = bankTree(bank.roles, bank.projects, bank.facts);
  const units = new Map<string, Unit>();
  for (const node of projectsIn(tree)) {
    if (node.role?.resumeRole === 'omit') {
      continue;
    }
    const clusters = clustersOf(node.project, node.facts, bank.technologies);
    if (clusters.length === 0) {
      continue;
    }
    const parent = node.role ? `role:${node.role.id}` : `project:${node.project.id}`;
    const unit = units.get(parent) ?? {
      parent,
      role: node.role,
      job: node.role !== null && !isSideRole(node.role),
      rank: 0,
      clusters: [],
      min: 0,
      max: 0,
      ceiling: 0,
      used: 0,
      tier1: false,
    };
    unit.clusters.push(...clusters);
    units.set(parent, unit);
  }
  const all = [...units.values()];
  const jobs = all.filter((unit) => unit.job);
  const months = bank.roles.flatMap((role) => [monthOf(role.start), monthOf(role.end)]);
  const now = monthOf(asOf) ?? Math.max(0, ...months.filter((month) => month !== null));
  const latestEnd = Math.max(0, ...jobs.map((unit) => monthOf(unit.role?.end ?? '') ?? now));
  for (const unit of all) {
    unit.clusters.sort((a, b) => b.altitude - a.altitude || a.id.localeCompare(b.id));
    const budget =
      unit.job && unit.role
        ? jobBudget(unit.role, latestEnd, now)
        : { min: jobs.length === 0 ? 1 : 0, max: jobs.length === 0 ? 2 : 1, tier1: false };
    unit.ceiling = budget.max;
    unit.max = Math.min(budget.max, unit.clusters.length);
    unit.min = Math.min(budget.min, unit.max);
    unit.tier1 = budget.tier1 && unit.min >= 3;
    unit.rank = unit.job ? jobs.indexOf(unit) : jobs.length + all.indexOf(unit);
  }
  scaleMinimums(all);
  return all;
}

const kindOrder = { required: 0, duty: 1, preferred: 2 } as const;

/**
 * The plan of a resume. In order:
 *
 * 1. Each recent primary or concurrent role reserves its top two clusters,
 *    so its flagship work is never crowded out by keyword matches.
 * 2. The backed points, then the adjacent ones, walk in the order required,
 *    duty, preferred, and the fewest matching roles first (MRV). A point a
 *    chosen slot shows already costs nothing. Otherwise it takes the best
 *    cluster of the newest role with room, less a load penalty, so a rare
 *    skill of an older role claims that role, and a common one spreads out.
 *    A side project takes a point only when no job can.
 * 3. Each job below its minimum takes its highest clusters left, so the
 *    whole work history shows.
 *
 * A topic a newer role covers counts against an older role's cluster. No
 * plan holds more than `resumeLimits.lines` slots. `asOf` is the month of
 * the run, as 2026-12, which ends a role held now.
 */
export function planResume(
  bank: PlanBank,
  fit: PlanFit,
  points: ReadonlyArray<FitPoint>,
  asOf = '',
): ResumePlan {
  const units = unitsOf(bank, asOf);
  const unitOf = new Map<string, Unit>();
  const clusterOf = new Map<string, Cluster>();
  const clusterById = new Map<string, Cluster>();
  for (const unit of units) {
    for (const cluster of unit.clusters) {
      unitOf.set(cluster.id, unit);
      clusterById.set(cluster.id, cluster);
      for (const fact of cluster.facts) {
        clusterOf.set(fact.id, cluster);
      }
    }
  }
  const posted = new Set(
    (fit.technologies ?? [])
      .filter((technology) => technology.count > 0)
      .flatMap((technology) => technology.projectIds),
  );
  const chosen = new Map<string, SlotReason>();
  const chosenFacts = new Set<string>();
  const live = points.flatMap((point, index) => {
    const ids = point.status === 'missing' ? [] : point.factIds.filter((id) => clusterOf.has(id));
    return ids.length > 0 ? [{ point, index, ids }] : [];
  });
  const overlap = (cluster: Cluster) =>
    live.filter(({ ids }) => cluster.facts.some((fact) => ids.includes(fact.id))).length;
  const total = () => chosen.size;
  /** Slots still needed for every other unit to reach its scaled minimum. */
  const reservedOther = (unit: Unit) =>
    units.reduce(
      (sum, other) => sum + (other === unit ? 0 : Math.max(0, other.min - other.used)),
      0,
    );
  /** Whether this unit can take another slot without starving any other unit's minimum. */
  const canTake = (unit: Unit) =>
    unit.used < unit.max && total() + 1 + reservedOther(unit) <= resumeLimits.lines;
  const choose = (cluster: Cluster, reason: SlotReason) => {
    const unit = unitOf.get(cluster.id);
    if (!unit || chosen.has(cluster.id) || total() >= resumeLimits.lines) {
      return;
    }
    chosen.set(cluster.id, reason);
    unit.used += 1;
    for (const fact of cluster.facts) {
      chosenFacts.add(fact.id);
    }
  };
  /** The topics that the chosen slots of roles newer than this unit cover. */
  const newerTopics = (unit: Unit) =>
    new Set(
      [...chosen.keys()].flatMap((id) => {
        const owner = unitOf.get(id);
        return owner && owner.rank < unit.rank ? [...(clusterById.get(id)?.topics ?? [])] : [];
      }),
    );
  const worth = (cluster: Cluster, unit: Unit) =>
    cluster.altitude -
    topicPenalty(cluster.topics, newerTopics(unit)) +
    (posted.has(cluster.project.id) ? 1 : 0);
  const open = (unit: Unit) => unit.clusters.filter((cluster) => !chosen.has(cluster.id));

  for (const unit of units.filter((each) => each.tier1)) {
    const picks: Array<Cluster> = [];
    while (picks.length < Math.min(2, unit.max) && canTake(unit)) {
      const best = open(unit)
        .map((cluster) => ({
          cluster,
          score:
            cluster.altitude - (picks.some((pick) => pick.project === cluster.project) ? 3 : 0),
        }))
        .toSorted((a, b) => b.score - a.score || overlap(b.cluster) - overlap(a.cluster))[0];
      if (!best) {
        break;
      }
      picks.push(best.cluster);
      choose(best.cluster, 'anchor');
    }
  }

  const parentsOf = (ids: ReadonlyArray<string>) =>
    new Set(ids.map((id) => unitOf.get(clusterOf.get(id)?.id ?? '')?.parent));
  const walk = live.toSorted(
    (a, b) =>
      Number(a.point.status !== 'found') - Number(b.point.status !== 'found') ||
      kindOrder[a.point.kind] - kindOrder[b.point.kind] ||
      parentsOf(a.ids).size - parentsOf(b.ids).size ||
      a.index - b.index,
  );
  for (const { ids } of walk) {
    if (ids.some((id) => chosenFacts.has(id))) {
      continue;
    }
    const candidates = [...new Set(ids.map((id) => clusterOf.get(id)))].filter(
      (cluster): cluster is Cluster => cluster !== undefined && !chosen.has(cluster.id),
    );
    const roomy = (cluster: Cluster) => {
      const unit = unitOf.get(cluster.id);
      return unit !== undefined && canTake(unit);
    };
    const jobs = candidates.filter((cluster) => unitOf.get(cluster.id)?.job && roomy(cluster));
    const pool = jobs.length > 0 ? jobs : candidates.filter(roomy);
    const best = pool
      .flatMap((cluster) => {
        const unit = unitOf.get(cluster.id);
        return unit
          ? [
              {
                cluster,
                role: -unit.rank - 1.5 * (unit.used / Math.max(1, unit.max)),
                score: worth(cluster, unit) + 2 * overlap(cluster),
              },
            ]
          : [];
      })
      .toSorted((a, b) => b.role - a.role || b.score - a.score)[0];
    if (best) {
      choose(best.cluster, 'point');
    }
  }

  for (const unit of units) {
    while (unit.used < unit.min) {
      const best = open(unit)
        .map((cluster) => ({ cluster, score: worth(cluster, unit) }))
        .toSorted((a, b) => b.score - a.score)[0];
      if (!best || total() >= resumeLimits.lines) {
        break;
      }
      choose(best.cluster, 'backfill');
    }
  }

  const slots = units.flatMap((unit) =>
    unit.clusters.flatMap((cluster) => {
      const reason = chosen.get(cluster.id);
      return reason ? [{ cluster, unit, reason }] : [];
    }),
  );
  const textsOf = (cluster: Cluster, found: boolean) =>
    live
      .filter(
        ({ point, ids }) =>
          (point.status === 'found') === found &&
          cluster.facts.some((fact) => ids.includes(fact.id)),
      )
      .map(({ point }) => point.text);
  return {
    slots: slots.map(({ cluster, unit, reason }, index) => ({
      slotId: `S${String(index + 1)}`,
      roleId: unit.role?.id ?? '',
      projectId: cluster.project.id,
      projectName: cluster.project.name,
      factIds: cluster.facts.map((fact) => fact.id),
      facts: cluster.facts.map((fact) => fact.text.trim()),
      technologies: cluster.technologies,
      isDailyMeasure: cluster.isDailyMeasure,
      coveredPointTexts: textsOf(cluster, true),
      adjacentPointTexts: textsOf(cluster, false),
      reason,
    })),
    budgets: units.map((unit) => ({
      parent: unit.parent,
      min: unit.min,
      max: unit.max,
      ceiling: unit.ceiling,
    })),
  };
}
