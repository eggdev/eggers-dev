import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Technologies from '@repo/bank/contract/technologies';
import type { TechnologyMatch } from '@repo/bank/contract/technologies';
import * as TechnologyRollup from '@repo/bank/contract/technology-rollup';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import type { EvidenceStatus, FitSkill } from '@repo/jobs/contract/fit-checks';
import * as Jobs from '@repo/jobs/contract/jobs';
import type { FitTechnology, JobRow } from '@repo/jobs/repo/rows-jobs';
import type { BankRecords } from '@repo/jobs/service/fit';

/**
 * The technologies of a fit rating: the ones a posting names, matched with
 * the owner's confirmed ones, as the prompt carries them and the fit record
 * keeps them, and the check that a strength claims no technology the owner
 * did not confirm.
 */

/** The texts that a posting's technologies are found in: its title and its posting, each apart. */
export function postingTextsOf(job: Pick<JobRow, 'title' | 'posting'>): ReadonlyArray<string> {
  return [job.title, job.posting].filter((text) => text.trim() !== '');
}

/**
 * The technologies of a posting, matched with the owner's confirmed ones
 * across the whole bank, private projects too: only the owner sees a
 * rating. A technology in the bank keeps the number of its projects and the
 * latest of them. One the bank lacks has the count 0. The technologies in
 * the bank come first, the most used first, then the missing ones, each in
 * the order the posting names them. At most `jobsLimits.fitTechnologies`.
 */
export function technologyMatchOf(
  found: ReadonlyArray<TechnologyMatch>,
  bank: BankRecords,
): ReadonlyArray<FitTechnology> {
  const uses = new Map(
    TechnologyRollup.technologiesOf(bank.projects, bank.roles, bank.technologies).map((use) => [
      use.key,
      use,
    ]),
  );
  const keys = new Set<string>();
  const matched = found.flatMap((match): FitTechnology[] => {
    if (keys.has(match.key)) {
      return [];
    }
    keys.add(match.key);
    const use = uses.get(match.key);
    return [
      {
        key: match.key,
        name: match.name,
        count: use?.count ?? 0,
        projectIds: use?.projectIds.slice(0, Jobs.jobsLimits.fitTechnologyProjects) ?? [],
      },
    ];
  });
  return matched
    .slice(0, Jobs.jobsLimits.fitTechnologies)
    .map((technology, position) => ({ technology, position }))
    .toSorted(
      (a, b) =>
        Number(b.technology.count > 0) - Number(a.technology.count > 0) ||
        b.technology.count - a.technology.count ||
        a.position - b.position,
    )
    .map(({ technology }) => technology);
}

/** The match of a posting's technologies as lines of the prompt. */
export function technologyLinesOf(
  technologies: ReadonlyArray<FitTechnology>,
): ReadonlyArray<string> {
  if (technologies.length === 0) {
    return ['The posting names no technology that the studio knows.'];
  }
  return [
    "The technologies that the posting names, as the studio matched them with the person's confirmed technologies. The studio counted the projects; use these counts.",
    ...technologies.map((technology) =>
      technology.count > 0
        ? `- ${technology.name}: in the bank, on ${technology.count === 1 ? '1 project' : `${String(technology.count)} projects`}`
        : `- ${technology.name}: not in the bank`,
    ),
  ];
}

/**
 * Whether a text names a technology that the owner did not confirm: a
 * catalog technology, or one of the posting's that the bank lacks.
 */
export function namesUnconfirmed(
  text: string,
  confirmed: ReadonlySet<string>,
  missing: ReadonlyArray<string>,
): boolean {
  return [
    ...Technologies.findTechnologies([text]),
    ...Technologies.checkedNames(missing, [text]),
  ].some((match) => !confirmed.has(match.key));
}

/**
 * The match of the posting's technologies with the names the model added,
 * kept only where the posting holds them, and matched with the bank as the
 * studio's own are. A name the studio's list has already counts once.
 */
export function fullMatchOf(
  technologies: ReadonlyArray<FitTechnology>,
  named: ReadonlyArray<string>,
  texts: ReadonlyArray<string>,
  bank: BankRecords,
): ReadonlyArray<FitTechnology> {
  const keys = new Set(technologies.map((technology) => technology.key));
  const added = Technologies.checkedNames(
    named.slice(0, Jobs.jobsLimits.fitTechnologies),
    texts,
  ).filter((match) => !keys.has(match.key));
  if (added.length === 0) {
    return technologies;
  }
  const studio = technologies.map((technology): TechnologyMatch => ({
    ...technology,
    kind: null,
    evidence: '',
  }));
  return technologyMatchOf([...studio, ...added], bank);
}

/** A skill of the model's answer, before the check. */
export type SkillAnswer = {
  readonly name: string;
  readonly status: EvidenceStatus;
  readonly facts: ReadonlyArray<string>;
};

/** What the check of the skill evidence reads. */
export type SkillCheck = {
  /** The texts of the posting, which must hold each skill the model adds. */
  readonly texts: ReadonlyArray<string>;
  /** The keys of the technologies that the owner confirmed. */
  readonly confirmed: ReadonlySet<string>;
  /** The bank's fact IDs of the short IDs a model cites. */
  readonly factIdsOf: (shorts: ReadonlyArray<string>) => ReadonlyArray<string>;
};

const keyOfName = (name: string) =>
  Technologies.catalogEntryOf(name)?.key ?? Technologies.technologyKeyOf(name);

/**
 * The skill evidence of a posting, by meaning and not by counting words:
 * each technology of the match, then each other skill the model names that
 * the posting holds, such as system design or on-call.
 *
 * - A technology is found only when the owner confirmed it on a project, and
 *   shows those projects. One the bank lacks is unclear when the model cites
 *   facts of work near it, and missing otherwise; it is never found.
 * - Another skill is found when the model says so and cites a fact the bank
 *   holds, unclear when it cites one, and missing otherwise.
 *
 * A fact ID the bank does not hold is never kept.
 */
export function skillEvidenceOf(
  technologies: ReadonlyArray<FitTechnology>,
  answers: ReadonlyArray<SkillAnswer>,
  check: SkillCheck,
): ReadonlyArray<FitSkill> {
  const said = new Map(answers.map((answer) => [keyOfName(answer.name), answer]));
  const skills: FitSkill[] = technologies.map((technology) => {
    if (technology.count > 0) {
      return {
        name: technology.name,
        status: 'found',
        factIds: [],
        projectIds: technology.projectIds,
      };
    }
    const answer = said.get(technology.key);
    const factIds = answer && answer.status !== 'missing' ? check.factIdsOf(answer.facts) : [];
    return {
      name: technology.name,
      status: factIds.length > 0 ? 'unclear' : 'missing',
      factIds,
      projectIds: [],
    };
  });
  const keys = new Set(technologies.map((technology) => technology.key));
  for (const answer of answers) {
    const [match] = Technologies.checkedNames([answer.name], check.texts);
    if (!match || keys.has(match.key)) {
      continue;
    }
    keys.add(match.key);
    const factIds = answer.status === 'missing' ? [] : check.factIdsOf(answer.facts);
    const technology = match.kind !== null;
    let status: EvidenceStatus = 'missing';
    if (technology && check.confirmed.has(match.key)) {
      status = 'found';
    } else if (factIds.length > 0) {
      status = answer.status === 'found' && !technology ? 'found' : 'unclear';
    }
    skills.push({
      name: match.name.slice(0, FitChecks.fitCheckLimits.skillName),
      status,
      factIds: status === 'missing' ? [] : factIds,
      projectIds: [],
    });
  }
  return skills.slice(0, FitChecks.fitCheckLimits.skills);
}

/**
 * How strongly the bank evidences a posting technology, distinguishing
 * recent grounded proficiency from mere presence or mention counts.
 */
type TechnologyEvidenceLevel = 'deep' | 'working' | 'mention' | 'missing';

export type TechnologyEvidence = {
  readonly key: string;
  readonly name: string;
  readonly projectCount: number;
  readonly jobProjectCount: number;
  readonly recentProjectCount: number;
  readonly recentJobProjectCount: number;
  readonly proficiencyFactIds: ReadonlyArray<string>;
  readonly projectIds: ReadonlyArray<string>;
  readonly level: TechnologyEvidenceLevel;
};

const recentRoleWindowMonths = 36;

const highSignalTiers = new Set(['impact', 'architecture', 'ops']);
const substantiveTiers = new Set(['impact', 'architecture', 'implementation', 'ops']);

const incidentalMentionRe =
  /\b(?:one[- ]off|helper\s+script|small\s+script|quick\s+script|glue\s+script|ad[- ]?hoc\s+script|utility\s+script|migration\s+script|tinker\w*|dabbl\w*|familiar(?:ity)?\s+with|exposure\s+to|basic\s+(?:knowledge|scripting|usage|understanding)|minor\s+(?:edits?|tweaks?|fixes?|changes?|scripts?)|hobby|toy\s+project|collaborat\w*\s+with|coordinat\w*\s+with|partner\w*\s+with|interfac\w*\s+with|handed\s+off\s+to|reviewed\s+only|read[- ]only|migrated\s+(?:off|away\s+from)|replaced\s+legacy|mentioned\s+in)\b/iu;

const proficiencyVerbRe =
  /\b(?:built|architected|designed|owned|led|scaled|shipped|implemented|engineered|optimized|reduced|improved|cut|launched|maintained|deployed|authored|developed|delivered|refactored|rebuilt|productionized|migrated\s+to)\b/iu;

const proficiencyScopeRe =
  /\b(?:production|platform|service|services|system|systems|api|apis|app|apps|application|applications|frontend|backend|ui|component|components|pipeline|pipelines|infrastructure|database|cluster|monorepo|sdk|library|framework|architecture|workers?|queues?|testing|test\s+suite|e2e|state\s+management|design\s+system|server|servers|client|clients|web|mobile|cli|runtime|engine|dashboard|portal|storefront)\b/iu;

function monthsSinceMonth(month: string, at: Date): number {
  const [year = 0, monthOf = 1] = month.split('-').map(Number);
  return (at.getUTCFullYear() - year) * 12 + (at.getUTCMonth() + 1 - monthOf);
}

function isRecentProject(project: Project | undefined, role: Role | undefined, at: Date): boolean {
  if (project?.active) {
    return true;
  }
  if (!role) {
    return false;
  }
  const end = role.end.trim();
  if (end === '') {
    return true;
  }
  return /^\d{4}-\d{2}/u.test(end) && monthsSinceMonth(end, at) <= recentRoleWindowMonths;
}

function factNamesTechnology(text: string, key: string, name: string): boolean {
  return (
    Technologies.findTechnologies([text]).some((match) => match.key === key) ||
    Technologies.checkedNames([name], [text]).length > 0
  );
}

function isProficiencyFact(fact: Fact, key: string, name: string): boolean {
  const text = fact.text.trim();
  if (text === '' || !factNamesTechnology(text, key, name) || incidentalMentionRe.test(text)) {
    return false;
  }
  if (fact.tier && substantiveTiers.has(fact.tier)) {
    return true;
  }
  return proficiencyVerbRe.test(text) && (/\p{N}/u.test(text) || proficiencyScopeRe.test(text));
}

function classifyTechnologyLevel(params: {
  readonly projectCount: number;
  readonly jobProjectCount: number;
  readonly recentProjectCount: number;
  readonly proficiencyFacts: ReadonlyArray<Fact>;
}): TechnologyEvidenceLevel {
  if (params.projectCount === 0) {
    return 'missing';
  }
  if (params.proficiencyFacts.length === 0) {
    return 'mention';
  }
  const hasHighSignal = params.proficiencyFacts.some(
    (fact) =>
      (typeof fact.tier === 'string' && highSignalTiers.has(fact.tier)) || /\p{N}/u.test(fact.text),
  );
  if (
    params.recentProjectCount >= 1 &&
    params.jobProjectCount >= 1 &&
    params.proficiencyFacts.length >= 2 &&
    (params.projectCount >= 2 || hasHighSignal)
  ) {
    return 'deep';
  }
  if (params.recentProjectCount >= 1 || params.jobProjectCount >= 1) {
    return 'working';
  }
  return 'mention';
}

/**
 * Assesses proficiency, depth, and recency for each matched posting technology
 * against the bank's projects, roles, and grounded facts. A technology listed
 * across projects without substantive proficiency facts stays `'mention'`.
 */
export function technologyEvidenceOf(
  technologies: ReadonlyArray<FitTechnology>,
  bank: BankRecords,
  at: Date,
): ReadonlyArray<TechnologyEvidence> {
  const rollups = new Map(
    TechnologyRollup.technologiesOf(bank.projects, bank.roles, bank.technologies).map((use) => [
      use.key,
      use,
    ]),
  );
  const projectById = new Map(bank.projects.map((project) => [project.id, project]));
  const roleById = new Map(bank.roles.map((role) => [role.id, role]));
  const factsByProject = new Map<string, Fact[]>();
  const factTextById = new Map<string, string>();
  for (const fact of bank.facts) {
    if (fact.text.trim() === '') {
      continue;
    }
    factTextById.set(fact.id, fact.text);
    const list = factsByProject.get(fact.projectId);
    if (list) {
      list.push(fact);
    } else {
      factsByProject.set(fact.projectId, [fact]);
    }
  }
  return technologies.map((technology): TechnologyEvidence => {
    const use = rollups.get(technology.key);
    const allProjectIds = use?.projectIds ?? technology.projectIds;
    const projectCount = use?.count ?? technology.count;
    if (projectCount === 0) {
      return {
        key: technology.key,
        name: technology.name,
        projectCount: 0,
        jobProjectCount: 0,
        recentProjectCount: 0,
        recentJobProjectCount: 0,
        proficiencyFactIds: [],
        projectIds: [],
        level: 'missing',
      };
    }
    let jobProjectCount = 0;
    let recentProjectCount = 0;
    let recentJobProjectCount = 0;
    const proficiencyFacts: Fact[] = [];
    for (const projectId of allProjectIds) {
      const project = projectById.get(projectId);
      const role = project?.roleId ? roleById.get(project.roleId) : undefined;
      const isJob = role !== undefined && !RoleKind.isSideRole(role);
      const isRecent = isRecentProject(project, role, at);
      if (isJob) {
        jobProjectCount += 1;
      }
      if (isRecent) {
        recentProjectCount += 1;
      }
      if (isJob && isRecent) {
        recentJobProjectCount += 1;
      }
      for (const fact of factsByProject.get(projectId) ?? []) {
        if (isProficiencyFact(fact, technology.key, technology.name)) {
          proficiencyFacts.push(fact);
        }
      }
    }
    const proficiencyFactIds = FitChecks.strongestFirst(
      [...new Set(proficiencyFacts.map((fact) => fact.id))],
      (id) => factTextById.get(id),
    );
    return {
      key: technology.key,
      name: technology.name,
      projectCount,
      jobProjectCount,
      recentProjectCount,
      recentJobProjectCount,
      proficiencyFactIds,
      projectIds: allProjectIds.slice(0, Jobs.jobsLimits.fitTechnologyProjects),
      level: classifyTechnologyLevel({
        projectCount,
        jobProjectCount,
        recentProjectCount,
        proficiencyFacts,
      }),
    };
  });
}

/** Turns quick technology evidence into `FitSkill` rows: mention-only stays `'unclear'`, never `'found'`. */
export function quickSkillEvidenceOf(
  evidence: ReadonlyArray<TechnologyEvidence>,
): ReadonlyArray<FitSkill> {
  return evidence.slice(0, FitChecks.fitCheckLimits.skills).map((item): FitSkill => {
    if (item.level === 'deep' || item.level === 'working') {
      return {
        name: item.name.slice(0, FitChecks.fitCheckLimits.skillName),
        status: 'found',
        factIds: item.proficiencyFactIds.slice(0, 3),
        projectIds: item.projectIds,
      };
    }
    if (item.level === 'mention') {
      return {
        name: item.name.slice(0, FitChecks.fitCheckLimits.skillName),
        status: 'unclear',
        factIds: [],
        projectIds: item.projectIds,
      };
    }
    return {
      name: item.name.slice(0, FitChecks.fitCheckLimits.skillName),
      status: 'missing',
      factIds: [],
      projectIds: [],
    };
  });
}
