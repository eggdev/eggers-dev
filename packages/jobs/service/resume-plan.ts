import type { Role } from '@repo/bank/contract/bank';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Tree from '@repo/bank/contract/tree';
import type { FitPoint } from '@repo/jobs/contract/fit-checks';
import * as Resume from '@repo/jobs/contract/resume';
import * as ResumeRoles from '@repo/jobs/contract/resume-roles';
import type { BankRecords } from '@repo/jobs/service/fit';
import * as ResumeAltitude from '@repo/jobs/service/resume-altitude';
import type { Cluster } from '@repo/jobs/service/resume-altitude';
import * as ResumeBaseline from '@repo/jobs/service/resume-baseline';
import * as ResumeBudget from '@repo/jobs/service/resume-budget';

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
  readonly clusters: Cluster[];
  min: number;
  max: number;
  ceiling: number;
  used: number;
  tier1: boolean;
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

/** The units of the plan, in resume date order, each with its clusters and budget. */
function unitsOf(bank: PlanBank, asOf: string): Unit[] {
  const tree = Tree.bankTree(bank.roles, bank.projects, bank.facts);
  const units = new Map<string, Unit>();
  const roles = tree.roles.toSorted((a, b) => ResumeRoles.newestFirst(a.role, b.role));
  for (const node of Tree.projectsIn({ ...tree, roles })) {
    if (node.role?.resumeRole === 'omit') {
      continue;
    }
    const clusters = ResumeAltitude.clustersOf(node.project, node.facts, bank.technologies);
    if (clusters.length === 0) {
      continue;
    }
    const parent = node.role ? `role:${node.role.id}` : `project:${node.project.id}`;
    const unit = units.get(parent) ?? {
      parent,
      role: node.role,
      job: node.role !== null && !RoleKind.isSideRole(node.role),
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
  const months = bank.roles.flatMap((role) => [
    ResumeBudget.monthOf(role.start),
    ResumeBudget.monthOf(role.end),
  ]);
  const now =
    ResumeBudget.monthOf(asOf) ?? Math.max(0, ...months.filter((month) => month !== null));
  const latestEnd = Math.max(
    0,
    ...jobs.map((unit) => Math.min(now, ResumeBudget.monthOf(unit.role?.end ?? '') ?? now)),
  );
  const bankHasTech = bank.technologies.some((chip) => chip.status === 'confirmed');
  const projectRole = new Map(bank.projects.map((project) => [project.id, project.roleId]));
  const rolesWithTech = new Set(
    bank.technologies
      .filter((chip) => chip.status === 'confirmed')
      .map((chip) => projectRole.get(chip.projectId) ?? '')
      .filter(Boolean),
  );
  for (const unit of all) {
    unit.clusters.sort((a, b) => b.altitude - a.altitude || a.id.localeCompare(b.id));
    const hasTech = !bankHasTech || (unit.role !== null && rolesWithTech.has(unit.role.id));
    const budget =
      unit.job && unit.role
        ? ResumeBudget.jobBudget(unit.role, latestEnd, now, hasTech)
        : { min: jobs.length === 0 ? 1 : 0, max: jobs.length === 0 ? 2 : 1, tier1: false };
    unit.ceiling = budget.max;
    unit.max = Math.min(budget.max, unit.clusters.length);
    unit.min = Math.min(budget.min, unit.max);
    unit.tier1 = budget.tier1 && unit.min >= 3;
    unit.rank = unit.job ? jobs.indexOf(unit) : jobs.length + all.indexOf(unit);
  }
  ResumeBudget.scaleMinimums(all);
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
  baselineFactKeys?: ReadonlySet<string>,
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
  const chosenProjects = new Set<string>();
  const inBaseline = (cluster: Cluster) =>
    baselineFactKeys?.has(ResumeBaseline.factKeyOf(cluster.facts.map((fact) => fact.id))) ? 0.5 : 0;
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
    unit.used < unit.max && total() + 1 + reservedOther(unit) <= Resume.resumeLimits.lines;
  const choose = (cluster: Cluster, reason: SlotReason) => {
    const unit = unitOf.get(cluster.id);
    if (!unit || chosen.has(cluster.id) || total() >= Resume.resumeLimits.lines) {
      return;
    }
    chosen.set(cluster.id, reason);
    chosenProjects.add(cluster.project.id);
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
  const chosenIn = (unit: Unit) =>
    [...chosen.keys()].flatMap((id) => {
      const prev = unitOf.get(id) === unit ? clusterById.get(id) : undefined;
      return prev ? [prev] : [];
    });
  const worth = (cluster: Cluster, unit: Unit) =>
    cluster.altitude -
    ResumeAltitude.topicPenalty(cluster.topics, newerTopics(unit)) -
    ResumeAltitude.sameRolePenalty(cluster, chosenIn(unit)) +
    (posted.has(cluster.project.id) ? 1 : 0);
  const open = (unit: Unit) => unit.clusters.filter((cluster) => !chosen.has(cluster.id));

  for (const unit of units.filter((each) => each.tier1)) {
    const picks: Cluster[] = [];
    while (picks.length < Math.min(2, unit.max) && canTake(unit)) {
      const best = open(unit)
        .map((cluster) => ({
          cluster,
          score:
            cluster.altitude +
            inBaseline(cluster) -
            (picks.some((pick) => pick.project === cluster.project) ? 3 : 0),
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
                repeated: Number(chosenProjects.has(cluster.project.id)),
                score: worth(cluster, unit) + 2 * overlap(cluster),
              },
            ]
          : [];
      })
      .toSorted((a, b) => b.role - a.role || a.repeated - b.repeated || b.score - a.score)[0];
    if (best) {
      choose(best.cluster, 'point');
    }
  }

  for (const unit of units) {
    while (unit.used < unit.min) {
      const best = open(unit)
        .map((cluster) => ({ cluster, score: worth(cluster, unit) }))
        .toSorted((a, b) => b.score - a.score)[0];
      if (!best || total() >= Resume.resumeLimits.lines) {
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
