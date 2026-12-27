/**
 * One posting shows once, however many sources find it. A posting on a job
 * board has its board key, `<provider>:<board>:<posting ID>`, and two jobs
 * with one board key are one posting. A job with no board key, such as a
 * Hacker News comment or an X post, or a job the owner typed, is matched by
 * its company and title, in a normal form. A posting with a board key is
 * also matched by name against the jobs without one, so a catalog posting
 * that Hacker News found first shows once. Two postings of one board with
 * the same title, such as one job in two cities, keep their own keys and
 * both show.
 */

/** Whether a posting key names a posting on a job board. */
export const isBoardKey = (key: string) => /^(?:greenhouse|lever|ashby|workday):/u.test(key);

/** Endings of a company name that do not tell two companies apart. */
const companyEndings =
  /\b(?:inc|llc|ltd|limited|gmbh|corp|corporation|co|plc|ag|sa|bv|oy|ab|as)\b/gu;

const words = (text: string) =>
  text
    .normalize('NFKD')
    .replaceAll(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('&', ' and ')
    .replaceAll(/[^\p{L}\p{N}+#]+/gu, ' ');

/** A title in its normal form: "Sr. Front-end Engineer" is "senior front end engineer". */
function titleKey(title: string) {
  return words(title)
    .replaceAll(/\bsr\b/gu, 'senior')
    .replaceAll(/\bjr\b/gu, 'junior')
    .replaceAll(/\s+/gu, ' ')
    .trim();
}

function companyKey(company: string) {
  return words(company).replaceAll(companyEndings, ' ').replaceAll(/\s+/gu, ' ').trim();
}

/** The name key of a job, its company and title in their normal form, or '' when either is empty. */
export function nameKeyOf(company: string, title: string): string {
  const name = companyKey(company);
  const role = titleKey(title);
  return name === '' || role === '' ? '' : `${name}|${role}`;
}

/** What the index reads of a job, stored or new. */
export type Keyed = {
  readonly company: string;
  readonly title: string;
  readonly postingKey: string;
};

/** The jobs an organization holds, to tell whether a new posting is one of them. */
export type JobIndex = {
  /** Whether the organization holds this posting already. */
  readonly holds: (posting: Keyed) => boolean;
  /** Adds a job, so a second posting of one run is checked against it too. */
  readonly add: (posting: Keyed) => void;
};

export function jobIndexOf(jobs: ReadonlyArray<Keyed>): JobIndex {
  const keys = new Set<string>();
  const names = new Set<string>();
  const unkeyedNames = new Set<string>();
  const add = (job: Keyed) => {
    const name = nameKeyOf(job.company, job.title);
    if (job.postingKey !== '') {
      keys.add(job.postingKey);
    }
    if (name !== '') {
      names.add(name);
      if (!isBoardKey(job.postingKey)) {
        unkeyedNames.add(name);
      }
    }
  };
  for (const job of jobs) {
    add(job);
  }
  return {
    holds: (posting) => {
      if (posting.postingKey !== '' && keys.has(posting.postingKey)) {
        return true;
      }
      const name = nameKeyOf(posting.company, posting.title);
      if (name === '') {
        return false;
      }
      return isBoardKey(posting.postingKey) ? unkeyedNames.has(name) : names.has(name);
    },
    add,
  };
}
