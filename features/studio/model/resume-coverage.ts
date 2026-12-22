import * as Technologies from '@repo/bank/contract/technologies';
import * as Tree from '@repo/bank/contract/tree';
import type { BankTree } from '@repo/bank/contract/tree';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import type { FitPoint, PointKind } from '@repo/jobs/contract/fit-checks';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import type { Resume } from '@repo/jobs/contract/resume';
import type { ResumeSections } from '@repo/jobs/contract/resume-document';

/**
 * How well the resume covers what the posting asks for, on Lever Talent
 * Fit's scale: evidence found counts 1, unclear 0.5, missing 0 (Lever's
 * talent-fit-in-lever page). The items are the posting's technologies, as
 * the fit rating matched them, the requirements the rating found in the
 * bank, and the gaps it found. A missing item that the bank holds offers a
 * fact to add as a line; a gap stays a gap, and nothing adds it.
 */

type CoverageStatus = 'found' | 'unclear' | 'missing';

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

const points: Readonly<globalThis.Record<CoverageStatus, number>> = {
  found: 1,
  unclear: 0.5,
  missing: 0,
};

/** The facts of the bank with text, numbered from 1 in the bank's order, as the prompts number them. */
function numberedFacts(tree: BankTree) {
  const facts = Tree.projectsIn(tree)
    .flatMap((node) =>
      node.facts.map((fact) => ({
        fact,
        projectId: node.project.id,
        omitted: node.role?.resumeRole === 'omit',
      })),
    )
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
  const said = new Set(
    Technologies.findTechnologies(entries.map(({ line }) => line.text)).map((m) => m.key),
  );
  const listed = new Set(skills.map((skill) => skill.key));
  const cited = new Set(entries.flatMap(({ line }) => line.factIds));
  const facts = numberedFacts(tree);
  const offerOf = (candidates: typeof facts): CoverageOffer | null => {
    const first = candidates.find(({ fact, omitted }) => !omitted && !cited.has(fact.id));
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
      Technologies.findTechnologies([fact.text]).some((match) => match.key === technology.key),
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

/**
 * Where one point of the posting stands on the resume:
 *
 * - `checked`: the rating found it, and a line cites one of its facts.
 * - `open`: the rating found it, and no line cites its facts now, as after an
 *   edit. Its strongest fact is offered as a line.
 * - `adjacent`: the bank shows work near it, not it. A line that cites a
 *   near fact addresses it, and counts only as partial.
 * - `unbacked`: no fact the bank holds now backs it.
 */
export type PointState = 'checked' | 'open' | 'adjacent' | 'unbacked';

/** One line that answers a point, with the facts of the point that it cites. */
type PointAnswer = {
  readonly index: number;
  readonly text: string;
  readonly facts: ReadonlyArray<CoverageOffer>;
};

type PointItem = {
  readonly key: string;
  readonly kind: PointKind;
  readonly text: string;
  readonly state: PointState;
  readonly answers: ReadonlyArray<PointAnswer>;
  readonly offer: CoverageOffer | null;
  /** The project of the first fact near an adjacent point, where a fact about it would go. */
  readonly projectId: string | null;
};

export type PointCoverage = {
  readonly items: ReadonlyArray<PointItem>;
  readonly checked: number;
  /** The adjacent points that a line addresses. */
  readonly adjacent: number;
  /** Whether every point is found and answered: the owner can claim every box. */
  readonly everyBox: boolean;
};

/**
 * Every point of the posting against the resume: the required and preferred
 * qualifications and the duties of the rating, each with the lines that cite
 * its facts. It is worked out from the rating and the lines on each render,
 * never stored, so it stays right after the owner edits or adds a line. A
 * bullet counts only for a point it cites a fact of; a Summary line counts
 * for none, and an unclear point is never checked, whatever cites it. A
 * rating of an older bank (`stale`) never checks every box: its facts may no
 * longer say its points.
 */
export function pointCoverageOf(
  fit: Parameters<typeof FitChecks.pointsOf>[0],
  sections: ResumeSections,
  tree: BankTree,
  stale = false,
): PointCoverage {
  const entries = [...sections.roles, ...sections.projects].flatMap((section) => section.entries);
  const facts = new Map(numberedFacts(tree).map((item) => [item.fact.id, item]));
  const offerOf = (id: string): CoverageOffer | null => {
    const item = facts.get(id);
    return item ? { factId: id, number: item.number, text: item.fact.text } : null;
  };
  const itemOf = (point: FitPoint, at: number): PointItem => {
    const held =
      point.status === 'missing'
        ? []
        : FitChecks.strongestFirst(point.factIds, (id) => facts.get(id)?.fact.text);
    const answers = entries.flatMap(({ index, line }) => {
      const cited = held.filter((id) => line.factIds.includes(id));
      return cited.length === 0
        ? []
        : [{ index, text: line.text, facts: cited.flatMap((id) => offerOf(id) ?? []) }];
    });
    let state: PointState = 'unbacked';
    if (held.length > 0) {
      if (point.status === 'unclear') {
        state = 'adjacent';
      } else {
        state = answers.length > 0 ? 'checked' : 'open';
      }
    }
    const offerId = held.find((id) => !facts.get(id)?.omitted) ?? '';
    return {
      key: `point:${String(at)}`,
      kind: point.kind,
      text: point.text,
      state,
      answers: state === 'unbacked' ? [] : answers,
      offer: state === 'open' ? offerOf(offerId) : null,
      projectId: state === 'adjacent' ? (facts.get(held[0] ?? '')?.projectId ?? null) : null,
    };
  };
  const items = FitChecks.pointsOf(fit).map(itemOf);
  const checked = items.filter((item) => item.state === 'checked').length;
  return {
    items,
    checked,
    adjacent: items.filter((item) => item.state === 'adjacent' && item.answers.length > 0).length,
    everyBox: !stale && items.length > 0 && checked === items.length,
  };
}

/** The summary of the points: "Every box checked", or how many are checked and how many are adjacent. */
export function pointSummaryOf(coverage: PointCoverage): string {
  if (coverage.everyBox) {
    return 'Every box checked';
  }
  const adjacent = coverage.adjacent > 0 ? `, ${String(coverage.adjacent)} adjacent` : '';
  return `${String(coverage.checked)} of ${String(coverage.items.length)} points${adjacent}`;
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
