import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import type { Certification, Education } from '@repo/bank/contract/credentials';
import { isSideRole } from '@repo/bank/contract/role-kind';
import { matchKeyOf } from '@repo/bank/contract/technologies';
import { bankTree, projectsIn } from '@repo/bank/contract/tree';

/**
 * Pure formatting and number-matching helpers shared by fit prompts and
 * grounded post-processing checks.
 */

const line = (label: string, value: string) => (value.trim() ? [`${label}: ${value.trim()}`] : []);

function monthsOf(role: Pick<Role, 'start' | 'end'>): string {
  if (!role.start && !role.end) {
    return '';
  }
  return `${role.start || 'unknown'} to ${role.end || 'now'}`;
}

function roleLineOf(role: Role): string {
  const months = monthsOf(role) ? `, ${monthsOf(role)}` : '';
  return isSideRole(role)
    ? `Side project: ${role.employer.trim() || 'unnamed'}${role.title.trim() ? `. Their part: ${role.title.trim()}` : ''}${months}`
    : `Role: ${role.title.trim() || 'untitled'} at ${role.employer.trim() || 'an unnamed employer'}${months}`;
}

function credentialLines(bank: {
  readonly education?: ReadonlyArray<Education>;
  readonly certifications?: ReadonlyArray<Certification>;
}): Array<string> {
  const schools = (bank.education ?? [])
    .map((school) =>
      [school.school, school.degree, school.field, school.honors, monthsOf(school)]
        .map((value) => value.trim())
        .filter(Boolean)
        .join(', '),
    )
    .filter(Boolean)
    .map((text) => `Education: ${text}`);
  const certifications = (bank.certifications ?? [])
    .map((item) =>
      [item.name, item.issuer, item.year]
        .map((value) => value.trim())
        .filter(Boolean)
        .join(', '),
    )
    .filter(Boolean)
    .map((text) => `Certification: ${text}`);
  const all = [...schools, ...certifications].map((text) => text.replaceAll('\n', ' '));
  return all.length > 0 ? ['', "The person's education and certifications.", ...all] : [];
}

function confirmedNamesOf(technologies: ReadonlyArray<ProjectTechnology>) {
  const names = new Map<string, Array<string>>();
  for (const chip of technologies) {
    if (chip.status === 'confirmed') {
      names.set(chip.projectId, [...(names.get(chip.projectId) ?? []), chip.name]);
    }
  }
  return (projectId: string) =>
    (names.get(projectId) ?? []).toSorted((a, b) =>
      a.localeCompare(b, 'en', { sensitivity: 'base' }),
    );
}

const unarySignRe =
  /(?:^|[^\p{L}\p{N})%−-])(?:([-−+])\s*[$€£¥]?|[$€£¥]([-−+])\s*|(negative|minus)\s+[$€£¥]?)$/iu;
const rangeLeftRe =
  /\d(?:[.,]\d+)?(?:%|(?:[℃℉]|°?[\p{L}]{1,6})|\s(?:k|m|mm|b|bn|ms|s|sec|secs|seconds?|min|mins|minutes?|h|hr|hrs|hours?|d|days?|wk|wks|weeks?|mo|mos|months?|yr|yrs|years?|x|bp|bps|kb|mb|gb|tb|pb|rps|qps|tps|us|ns|hz|khz|mhz|ghz))?$/iu;

export function numbersIn(text: string): ReadonlyArray<string> {
  const clean = text.replaceAll(/^[ \t]*[-+*][ \t]+/gmu, '');
  return [...clean.matchAll(/\d{1,12}(?:[.,]\d{1,12}){0,4}/gu)].map((match) => {
    const num = match[0].replaceAll(',', '');
    const before = clean.slice(0, match.index);
    const hit = unarySignRe.exec(before);
    const raw = hit ? (hit[1] ?? hit[2] ?? hit[3] ?? '') : '';
    if (!hit || raw === '+') {
      return num;
    }
    const isRange =
      raw === '-' &&
      /\s/u.test(hit[0].slice(hit[0].indexOf(raw) + 1)) &&
      rangeLeftRe.test(before.slice(0, hit.index).trimEnd());
    return isRange ? num : `-${num}`;
  });
}

export const listOf = (values: ReadonlyArray<string>) =>
  values.length ? values.join(', ') : 'any';

export const defusedTag = (tag: string) => (text: string) =>
  text.replaceAll(new RegExp(`<\\s*(?:\\/\\s*)?${tag}`, 'giu'), `[${tag}`);

export const fittedText = (text: string, max: number) => text.trim().slice(0, max).trim();

type KnowledgeAccumulator = {
  readonly factIdOf: Map<string, string>;
  readonly factTextOf: Map<string, string>;
  readonly factSourcesOf: Map<string, ReadonlyArray<string>>;
  readonly lines: Array<string>;
  factCount: number;
  learningCount: number;
};

function roleHeaderLines(role: Role | null): ReadonlyArray<string> {
  if (!role) {
    return ['Projects outside any employer:'];
  }
  const extra = isSideRole(role)
    ? []
    : [
        ...line('Standard title', role.standardTitle ?? ''),
        ...line('Location', role.location ?? ''),
      ];
  return [roleLineOf(role), ...extra.map((part) => `  ${part}`)];
}

function appendProjectKnowledge(
  acc: KnowledgeAccumulator,
  node: ReturnType<typeof projectsIn>[number],
  technologies: ReadonlyArray<string>,
  includeLearningIds: boolean,
) {
  const roleContext = node.role
    ? [
        node.role.employer.trim(),
        node.role.legalName?.trim() ?? '',
        node.role.title.trim(),
        node.role.standardTitle?.trim() ?? '',
      ].filter(Boolean)
    : [];
  const metaSources = [...roleContext, node.project.name.trim(), ...technologies].filter(Boolean);
  acc.lines.push(`  Project: ${node.project.name.trim() || 'untitled'}`);
  for (const part of [
    ...line('Context', node.project.context),
    ...line('Action', node.project.action),
    ...line('Result', node.project.result),
    ...(includeLearningIds ? [] : line('Learning', node.project.learning)),
    ...line('Team size', node.project.teamSize ?? ''),
    ...line('Partner teams', node.project.partners ?? ''),
    ...line('Users or scale', node.project.reach ?? ''),
  ]) {
    acc.lines.push(`    ${part.replaceAll('\n', ' ')}`);
  }
  const learningText = node.project.learning.trim();
  if (includeLearningIds && learningText) {
    acc.learningCount += 1;
    const short = `L${acc.learningCount}`;
    const id = `learning:${node.project.id}`;
    acc.factIdOf.set(short, id);
    acc.factTextOf.set(id, learningText);
    acc.factSourcesOf.set(id, [learningText, ...metaSources]);
    acc.lines.push(`    [${short}] Learning: ${learningText.replaceAll('\n', ' ')}`);
  }
  if (technologies.length > 0) {
    acc.lines.push(`    Technologies: ${technologies.join(', ')}`);
  }
  for (const fact of node.facts) {
    const text = fact.text.trim();
    if (text) {
      acc.factCount += 1;
      const short = `F${acc.factCount}`;
      acc.factIdOf.set(short, fact.id);
      acc.factTextOf.set(fact.id, text);
      acc.factSourcesOf.set(fact.id, [text, ...metaSources]);
      acc.lines.push(`    [${short}] ${text.replaceAll('\n', ' ')}`);
    }
  }
}

/** Formatted roles, projects, technologies, facts, and credentials shared across fit and interview prep prompts. */
export function bankKnowledgeOf(
  bank: {
    readonly roles: ReadonlyArray<Role>;
    readonly projects: ReadonlyArray<Project>;
    readonly facts: ReadonlyArray<Fact>;
    readonly technologies: ReadonlyArray<ProjectTechnology>;
    readonly education?: ReadonlyArray<Education>;
    readonly certifications?: ReadonlyArray<Certification>;
  },
  options?: { readonly includeLearningIds?: boolean },
) {
  const includeLearningIds = options?.includeLearningIds === true;
  const tree = bankTree(bank.roles, bank.projects, bank.facts);
  const technologiesOfProject = confirmedNamesOf(bank.technologies);
  const acc: KnowledgeAccumulator = {
    factIdOf: new Map<string, string>(),
    factTextOf: new Map<string, string>(),
    factSourcesOf: new Map<string, ReadonlyArray<string>>(),
    lines: ["The person's knowledge bank.", ''],
    factCount: 0,
    learningCount: 0,
  };
  let lastRole: Role | null | undefined;
  for (const node of projectsIn(tree)) {
    if (node.role !== lastRole) {
      lastRole = node.role;
      acc.lines.push(...roleHeaderLines(node.role));
    }
    appendProjectKnowledge(acc, node, technologiesOfProject(node.project.id), includeLearningIds);
  }
  acc.lines.push(...credentialLines(bank));
  const technologyKeys = new Set(
    bank.technologies.filter((chip) => chip.status === 'confirmed').map(matchKeyOf),
  );
  return {
    lines: acc.lines,
    technologyKeys,
    factIdOf: acc.factIdOf,
    factTextOf: acc.factTextOf,
    factSourcesOf: acc.factSourcesOf,
  };
}
