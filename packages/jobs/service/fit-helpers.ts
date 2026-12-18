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

export function numbersIn(text: string): ReadonlyArray<string> {
  return [...text.matchAll(/\d+(?:[.,]\d+)*/gu)].map((match) => match[0].replaceAll(',', ''));
}

export const listOf = (values: ReadonlyArray<string>) =>
  values.length ? values.join(', ') : 'any';

export const defusedTag = (tag: string) => (text: string) =>
  text.replaceAll(new RegExp(`<\\s*\\/?\\s*${tag}`, 'giu'), `[${tag}`);

export const fittedText = (text: string, max: number) => text.trim().slice(0, max).trim();

/** Formatted roles, projects, technologies, facts, and credentials shared across fit and interview prep prompts. */
export function bankKnowledgeOf(bank: {
  readonly roles: ReadonlyArray<Role>;
  readonly projects: ReadonlyArray<Project>;
  readonly facts: ReadonlyArray<Fact>;
  readonly technologies: ReadonlyArray<ProjectTechnology>;
  readonly education?: ReadonlyArray<Education>;
  readonly certifications?: ReadonlyArray<Certification>;
}) {
  const tree = bankTree(bank.roles, bank.projects, bank.facts);
  const technologiesOfProject = confirmedNamesOf(bank.technologies);
  const factIdOf = new Map<string, string>();
  const factTextOf = new Map<string, string>();
  const lines: Array<string> = ["The person's knowledge bank.", ''];
  let lastRole: Role | null | undefined;
  for (const node of projectsIn(tree)) {
    if (node.role !== lastRole) {
      lastRole = node.role;
      lines.push(node.role ? roleLineOf(node.role) : 'Projects outside any employer:');
      if (node.role && !isSideRole(node.role)) {
        for (const part of [
          ...line('Standard title', node.role.standardTitle ?? ''),
          ...line('Location', node.role.location ?? ''),
        ]) {
          lines.push(`  ${part}`);
        }
      }
    }
    lines.push(`  Project: ${node.project.name.trim() || 'untitled'}`);
    for (const part of [
      ...line('Context', node.project.context),
      ...line('Action', node.project.action),
      ...line('Result', node.project.result),
      ...line('Learning', node.project.learning),
      ...line('Team size', node.project.teamSize ?? ''),
      ...line('Partner teams', node.project.partners ?? ''),
      ...line('Users or scale', node.project.reach ?? ''),
    ]) {
      lines.push(`    ${part.replaceAll('\n', ' ')}`);
    }
    const technologies = technologiesOfProject(node.project.id);
    if (technologies.length > 0) {
      lines.push(`    Technologies: ${technologies.join(', ')}`);
    }
    for (const fact of node.facts) {
      const text = fact.text.trim();
      if (text) {
        const short = `F${factIdOf.size + 1}`;
        factIdOf.set(short, fact.id);
        factTextOf.set(fact.id, text);
        lines.push(`    [${short}] ${text.replaceAll('\n', ' ')}`);
      }
    }
  }
  lines.push(...credentialLines(bank));
  const technologyKeys = new Set(
    bank.technologies.filter((chip) => chip.status === 'confirmed').map(matchKeyOf),
  );
  return { lines, technologyKeys, factIdOf, factTextOf };
}
