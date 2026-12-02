import type { ResumeSections } from '@features/studio/components/resume-export';
import { findTechnologies } from '@repo/bank/contract/technologies';
import { projectsIn } from '@repo/bank/contract/tree';
import type { BankTree } from '@repo/bank/contract/tree';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import type { Resume } from '@repo/jobs/contract/resume';

/**
 * How well the resume covers what the posting asks for, on Lever Talent
 * Fit's scale: evidence found counts 1, unclear 0.5, missing 0 (Lever's
 * talent-fit-in-lever page). The items are the posting's technologies, as
 * the fit rating matched them, the requirements the rating found in the
 * bank, and the gaps it found. A missing item that the bank holds offers a
 * fact to add as a line; a gap stays a gap, and nothing adds it.
 */

export type CoverageStatus = 'found' | 'unclear' | 'missing';

/** A fact to add as a line, with its number as the studio's prompts give it, such as F3. */
type CoverageOffer = {
  readonly factId: string;
  readonly number: number;
  readonly text: string;
};

export type CoverageItem = {
  readonly key: string;
  readonly label: string;
  readonly kind: 'technology' | 'requirement' | 'gap';
  readonly status: CoverageStatus;
  readonly offer: CoverageOffer | null;
};

const points: Readonly<Record<CoverageStatus, number>> = { found: 1, unclear: 0.5, missing: 0 };

/** The facts of the bank with text, numbered from 1 in the bank's order, as the prompts number them. */
function numberedFacts(tree: BankTree) {
  const facts = projectsIn(tree)
    .flatMap((node) => node.facts.map((fact) => ({ fact, projectId: node.project.id })))
    .filter(({ fact }) => fact.text.trim() !== '');
  return facts.map((item, at) => ({ ...item, number: at + 1 }));
}

/** The coverage of one resume: each item with its status, and the score as a share of 1. */
export function coverageOf(
  fit: Pick<Fit, 'technologies' | 'strengths' | 'gaps'>,
  sections: ResumeSections,
  skills: ReadonlyArray<{ readonly key: string }>,
  tree: BankTree,
): { readonly items: ReadonlyArray<CoverageItem>; readonly score: number } {
  const entries = [
    ...sections.summary,
    ...[...sections.roles, ...sections.projects].flatMap((section) => section.entries),
  ];
  const said = new Set(findTechnologies(entries.map(({ line }) => line.text)).map((m) => m.key));
  const listed = new Set(skills.map((skill) => skill.key));
  const cited = new Set(entries.flatMap(({ line }) => line.factIds));
  const facts = numberedFacts(tree);
  const offerOf = (candidates: typeof facts): CoverageOffer | null => {
    const first = candidates.find(({ fact }) => !cited.has(fact.id));
    return first ? { factId: first.fact.id, number: first.number, text: first.fact.text } : null;
  };
  const technologies = (fit.technologies ?? []).map((technology): CoverageItem => {
    let status: CoverageStatus = 'missing';
    if (said.has(technology.key)) {
      status = 'found';
    } else if (listed.has(technology.key)) {
      status = 'unclear';
    }
    const own = facts.filter(({ projectId }) => technology.projectIds.includes(projectId));
    const naming = own.filter(({ fact }) =>
      findTechnologies([fact.text]).some((match) => match.key === technology.key),
    );
    return {
      key: `technology:${technology.key}`,
      label: technology.name,
      kind: technology.count > 0 || status === 'found' ? 'technology' : 'gap',
      status,
      offer: status === 'found' || technology.count === 0 ? null : offerOf([...naming, ...own]),
    };
  });
  const requirements = fit.strengths.map((strength, at): CoverageItem => {
    const found = strength.factIds.some((id) => cited.has(id));
    return {
      key: `requirement:${String(at)}`,
      label: strength.text,
      kind: 'requirement',
      status: found ? 'found' : 'missing',
      offer: found ? null : offerOf(facts.filter(({ fact }) => strength.factIds.includes(fact.id))),
    };
  });
  const gaps = fit.gaps.map((gap, at): CoverageItem => ({
    key: `gap:${String(at)}`,
    label: gap,
    kind: 'gap',
    status: 'missing',
    offer: null,
  }));
  const items = [...technologies, ...requirements, ...gaps];
  const total = items.reduce((sum, item) => sum + points[item.status], 0);
  return { items, score: items.length > 0 ? total / items.length : 0 };
}

/** A company name as two jobs compare it: lower case, with marks and a legal suffix dropped. */
const companyKey = (company: string) =>
  company
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
    .replaceAll(/\b(?:inc|llc|ltd|co|corp|corporation|gmbh)\b/gu, '')
    .trim();

/**
 * The other jobs at the same company that have a resume with lines. Amazon
 * and Meta keep one resume per candidate across their roles
 * (big-org-recruiter: `amazon/online-application`, `meta/hiring-process`),
 * so the owner should know before a second application there.
 */
export function sameCompanyResumes<J extends Pick<Job, 'id' | 'company'>>(
  job: Pick<Job, 'id' | 'company'>,
  jobs: ReadonlyArray<J>,
  resumes: ReadonlyArray<Pick<Resume, 'id' | 'lines'>>,
): ReadonlyArray<J> {
  const key = companyKey(job.company);
  if (key === '') {
    return [];
  }
  const written = new Set(
    resumes.filter((resume) => resume.lines.length > 0).map((resume) => resume.id),
  );
  return jobs.filter(
    (other) => other.id !== job.id && written.has(other.id) && companyKey(other.company) === key,
  );
}
