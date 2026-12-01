import { checkedNames, findTechnologies } from '@repo/bank/contract/technologies';
import type { TechnologyMatch } from '@repo/bank/contract/technologies';
import { technologiesOf } from '@repo/bank/contract/technology-rollup';
import { jobsLimits } from '@repo/jobs/contract/jobs';
import type { FitTechnology, JobRow } from '@repo/jobs/repo/schema';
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
    technologiesOf(bank.projects, bank.roles, bank.technologies).map((use) => [use.key, use]),
  );
  const keys = new Set<string>();
  const matched = found.flatMap((match): Array<FitTechnology> => {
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
        projectIds: use?.projectIds.slice(0, jobsLimits.fitTechnologyProjects) ?? [],
      },
    ];
  });
  return matched
    .slice(0, jobsLimits.fitTechnologies)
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
  return [...findTechnologies([text]), ...checkedNames(missing, [text])].some(
    (match) => !confirmed.has(match.key),
  );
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
  const added = checkedNames(named.slice(0, jobsLimits.fitTechnologies), texts).filter(
    (match) => !keys.has(match.key),
  );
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
