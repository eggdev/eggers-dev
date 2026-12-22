import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import * as Technologies from '@repo/bank/contract/technologies';
import * as PrepGroundingLex from '@repo/jobs/contract/prep-grounding-lex';
import * as PrepGroundingPolarity from '@repo/jobs/contract/prep-grounding-polarity';
import { hasNumberUnitMismatch } from '@repo/jobs/contract/prep-grounding-units';
import * as PromptRules from '@repo/jobs/contract/prompt-rules';
import * as ResumeClaims from '@repo/jobs/contract/resume-claims';

/**
 * Shared Hard-Invariant-4 grounding checks for private interview prep and
 * fit role-problem statements: lives in contracts so both server validation
 * and Studio UI verify answers, notes, and role problems against live facts.
 */

function hasUnbackedInflation(text: string, sources: ReadonlyArray<string>): boolean {
  const joinedSources = sources.join('\n');
  return PrepGroundingLex.inflationTerms.some((re) => re.test(text) && !re.test(joinedSources));
}

function fnv1aBase36(text: string): string {
  let hash = 0x81_1c_9d_c5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.codePointAt(i) ?? 0;
    hash = Math.imul(hash, 0x01_00_01_93);
  }
  return (hash >>> 0).toString(36).slice(0, 16);
}

export type PrepGroundBank = {
  readonly technologyKeys: ReadonlySet<string>;
  readonly factTextOf: ReadonlyMap<string, string>;
  readonly factSourcesOf: ReadonlyMap<string, ReadonlyArray<string>>;
};

/** Builds a contract-level grounding lookup from current synced bank records. */
export function prepGroundBankOf(bank: {
  readonly roles: ReadonlyArray<Role>;
  readonly projects: ReadonlyArray<Project>;
  readonly facts: ReadonlyArray<Fact>;
  readonly technologies: ReadonlyArray<ProjectTechnology>;
}): PrepGroundBank {
  const roleById = new Map(bank.roles.map((role) => [role.id, role]));
  const projectById = new Map(bank.projects.map((project) => [project.id, project]));
  const techNamesByProject = new Map<string, string[]>();
  const technologyKeys = new Set<string>();
  for (const chip of bank.technologies) {
    if (chip.status === 'confirmed') {
      technologyKeys.add(Technologies.matchKeyOf(chip));
      techNamesByProject.set(chip.projectId, [
        ...(techNamesByProject.get(chip.projectId) ?? []),
        chip.name,
      ]);
    }
  }
  const metaOfProject = (projectId: string): ReadonlyArray<string> => {
    const project = projectById.get(projectId);
    if (!project) {
      return techNamesByProject.get(projectId) ?? [];
    }
    const role = roleById.get(project.roleId);
    const roleParts = role
      ? [role.employer, role.legalName ?? '', role.title, role.standardTitle ?? '']
      : [];
    return [
      ...roleParts,
      project.name,
      ...(techNamesByProject.get(projectId) ?? []).toSorted((a, b) =>
        a.localeCompare(b, 'en', { sensitivity: 'base' }),
      ),
    ]
      .map((s) => s.trim())
      .filter(Boolean);
  };
  const factTextOf = new Map<string, string>();
  const factSourcesOf = new Map<string, ReadonlyArray<string>>();
  for (const project of bank.projects) {
    const learning = project.learning.trim();
    if (learning !== '') {
      const id = `learning:${project.id}`;
      factTextOf.set(id, learning);
      factSourcesOf.set(id, [learning, ...metaOfProject(project.id)]);
    }
  }
  for (const fact of bank.facts) {
    const text = fact.text.trim();
    if (text !== '') {
      factTextOf.set(fact.id, text);
      factSourcesOf.set(fact.id, [text, ...metaOfProject(fact.projectId)]);
    }
  }
  return { technologyKeys, factTextOf, factSourcesOf };
}

/** Stable short hash of the cited facts and project/role metadata backing one answer or note. */
export function evidenceBasisOf(factIds: ReadonlyArray<string>, bank: PrepGroundBank): string {
  if (factIds.length === 0) {
    return '';
  }
  const payload = factIds.map((id) => ({
    id,
    text: bank.factTextOf.get(id) ?? '',
    sources: bank.factSourcesOf.get(id) ?? [],
  }));
  return fnv1aBase36(JSON.stringify(payload));
}

export const withHiringManagerBasis = (bankVersion: string, basis: string): string =>
  basis ? `${bankVersion}|hm:${basis}` : bankVersion;

export function hiringManagerBasisFromVersion(bankVersion: string): string {
  const match = bankVersion.match(/\|hm:([a-z0-9]+)$/u);
  return match?.[1] ?? '';
}

/** Checks whether an interview Q&A answer or outreach note is strictly grounded in cited bank evidence. */
export function isGroundedPrepText(params: {
  readonly text: string;
  readonly factIds: ReadonlyArray<string>;
  readonly bank: PrepGroundBank;
  readonly avoidTerms: ReadonlyArray<string>;
  readonly missingTechs: ReadonlyArray<string>;
}): boolean {
  if (!params.text || params.factIds.length === 0) {
    return false;
  }
  if (!PromptRules.isCleanFitText(params.text, params.avoidTerms)) {
    return false;
  }
  const citedTexts = params.factIds.map((id) => params.bank.factTextOf.get(id) ?? '');
  if (citedTexts.some((item) => item === '')) {
    return false;
  }
  const factNumbers = new Set(citedTexts.flatMap(PrepGroundingLex.numbersIn));
  if (
    !PrepGroundingLex.numbersIn(params.text).every((number) => factNumbers.has(number)) ||
    hasNumberUnitMismatch(params.text, citedTexts, true)
  ) {
    return false;
  }
  const citedSources = params.factIds.flatMap((id) => params.bank.factSourcesOf.get(id) ?? []);
  if (
    hasUnbackedInflation(params.text, citedSources) ||
    PrepGroundingPolarity.hasPolarityOrDirectionConflict(
      params.text,
      citedTexts,
      PrepGroundingLex.topicStemsOf,
    )
  ) {
    return false;
  }
  const direct = PrepGroundingLex.sharedStemStats(params.text, citedTexts);
  const full = PrepGroundingLex.sharedStemStats(params.text, citedSources);
  if (full.total === 0) {
    return false;
  }
  const minDirect = Math.min(2, direct.sourceCount, direct.total);
  if (direct.shared < minDirect || full.shared !== full.total) {
    return false;
  }
  if (
    PrepGroundingLex.namesUnconfirmed(params.text, params.bank.technologyKeys, params.missingTechs)
  ) {
    return false;
  }
  return ResumeClaims.claimProblem(params.text, citedSources) === null;
}

/** Checks whether a standalone role-problem sentence is strictly grounded in its posting sources. */
export function isGroundedProblemStatement(params: {
  readonly problem: string;
  readonly postingSources: ReadonlyArray<string>;
  readonly avoidTerms?: ReadonlyArray<string>;
}): boolean {
  const { problem, postingSources, avoidTerms = [] } = params;
  if (!problem || !PromptRules.isCleanFitText(problem, avoidTerms)) {
    return false;
  }
  const postingNumbers = new Set(postingSources.flatMap(PrepGroundingLex.numbersIn));
  if (
    !PrepGroundingLex.numbersIn(problem).every((n) => postingNumbers.has(n)) ||
    hasNumberUnitMismatch(problem, postingSources)
  ) {
    return false;
  }
  if (
    PrepGroundingPolarity.hasPolarityOrDirectionConflict(
      problem,
      postingSources,
      PrepGroundingLex.topicStemsOf,
    )
  ) {
    return false;
  }
  const pr = PrepGroundingLex.sharedStemStats(problem, postingSources);
  if (pr.total === 0 || pr.shared < Math.min(2, pr.total) || pr.shared / pr.total < 0.45) {
    return false;
  }
  return ResumeClaims.claimProblem(problem, postingSources) === null;
}

/** Checks whether an extracted role problem and its evidence are strictly grounded in the posting. */
export function isGroundedRoleProblem(params: {
  readonly problem: string;
  readonly evidence: string;
  readonly postingSources: ReadonlyArray<string>;
  readonly avoidTerms: ReadonlyArray<string>;
}): boolean {
  const { problem, evidence, postingSources, avoidTerms } = params;
  if (!problem || !evidence) {
    return false;
  }
  if (problem === evidence) {
    return isGroundedProblemStatement({ problem, postingSources, avoidTerms });
  }
  if (!PromptRules.isCleanFitText(evidence, avoidTerms)) {
    return false;
  }
  const postingNumbers = new Set(postingSources.flatMap(PrepGroundingLex.numbersIn));
  if (
    !PrepGroundingLex.numbersIn(evidence).every((n) => postingNumbers.has(n)) ||
    hasNumberUnitMismatch(evidence, postingSources) ||
    PrepGroundingPolarity.hasPolarityOrDirectionConflict(
      evidence,
      postingSources,
      PrepGroundingLex.topicStemsOf,
    )
  ) {
    return false;
  }
  const ev = PrepGroundingLex.sharedStemStats(evidence, postingSources);
  if (ev.total === 0 || ev.shared < Math.min(2, ev.total) || ev.shared / ev.total < 0.4) {
    return false;
  }
  if (ResumeClaims.claimProblem(evidence, postingSources) !== null) {
    return false;
  }
  return isGroundedProblemStatement({ problem, postingSources, avoidTerms });
}
