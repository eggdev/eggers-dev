import { isCleanFitText } from '@repo/jobs/contract/prompt-rules';
import { claimProblem } from '@repo/jobs/contract/resume-claims';
import { numbersIn } from '@repo/jobs/service/fit-helpers';
import { namesUnconfirmed } from '@repo/jobs/service/fit-technologies';

/**
 * Deterministic Hard-Invariant-4 grounding checks for private interview prep:
 * every answer and hiring-manager note must trace its numbers, entities,
 * titles, technologies, and substance strictly to its cited bank facts or
 * learning insights; every role problem must trace directly to the target posting.
 */

const functionWords = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'this',
  'that',
  'these',
  'those',
  'into',
  'onto',
  'you',
  'your',
  'our',
  'are',
  'was',
  'were',
  'will',
  'can',
  'could',
  'would',
  'should',
  'has',
  'have',
  'had',
  'not',
  'but',
  'all',
  'how',
  'did',
  'its',
  'use',
  'using',
]);

const inflationTerms: ReadonlyArray<{ readonly label: string; readonly re: RegExp }> = [
  { label: 'founded', re: /\bfounded\b/iu },
  { label: 'co-founded', re: /\bco-?founded\b/iu },
  { label: 'ceo', re: /\bceo\b/iu },
  { label: 'cto', re: /\bcto\b/iu },
  { label: 'cfo', re: /\bcfo\b/iu },
  { label: 'coo', re: /\bcoo\b/iu },
  { label: 'vp', re: /\b(?:vp|svp|evp)\b/iu },
  { label: 'executive', re: /\bexecutive\b/iu },
  { label: 'entire company', re: /\b(?:entire|whole)\s+company\b/iu },
  { label: 'company-wide', re: /\bcompany-?wide\b/iu },
  { label: 'org-wide', re: /\borg(?:anization)?-?wide\b/iu },
  { label: 'division', re: /\bdivision\b/iu },
  { label: 'department', re: /\bdepartment\b/iu },
  { label: 'patented', re: /\bpatented\b/iu },
  { label: 'phd', re: /\b(?:phd|doctorate)\b/iu },
  { label: 'built from scratch', re: /\b(?:built|created)\s+from\s+scratch\b/iu },
  { label: 'single-handedly', re: /\bsingle-?handedly\b/iu },
];

function stem(word: string): string {
  let base = word.toLowerCase();
  if (base.length >= 6 && base.endsWith('ing')) {
    base = base.slice(0, -3);
  } else if (base.length >= 6 && base.endsWith('ers')) {
    base = base.slice(0, -3);
  } else if (base.length >= 6 && base.endsWith('er')) {
    base = base.slice(0, -2);
  } else if (base.length >= 5 && base.endsWith('ed')) {
    base = base.slice(0, -2);
  } else if (base.length >= 5 && base.endsWith('ies')) {
    base = `${base.slice(0, -3)}y`;
  } else if (base.length >= 5 && base.endsWith('es')) {
    base = base.slice(0, -2);
  } else if (base.length >= 4 && base.endsWith('s')) {
    base = base.slice(0, -1);
  }
  return base.length >= 5 && base.endsWith('e') ? base.slice(0, -1) : base;
}

function topicStemsOf(text: string): ReadonlyArray<string> {
  const out: Array<string> = [];
  const seen = new Set<string>();
  for (const match of text.toLowerCase().matchAll(/[\p{L}\p{N}]+/gu)) {
    const token = match[0];
    const hasDigit = /\d/u.test(token);
    if (!hasDigit && (token.length < 3 || functionWords.has(token))) {
      continue;
    }
    const stemmed = hasDigit ? token : stem(token);
    if (!seen.has(stemmed)) {
      seen.add(stemmed);
      out.push(stemmed);
    }
  }
  return out;
}

function sharedStemStats(
  candidate: string,
  sources: ReadonlyArray<string>,
): { readonly shared: number; readonly total: number; readonly sourceCount: number } {
  const candidateStems = topicStemsOf(candidate);
  const sourceSet = new Set(sources.flatMap(topicStemsOf));
  let shared = 0;
  for (const token of candidateStems) {
    if (sourceSet.has(token)) {
      shared += 1;
    }
  }
  return { shared, total: candidateStems.length, sourceCount: sourceSet.size };
}

function hasUnbackedInflation(text: string, sources: ReadonlyArray<string>): boolean {
  const joinedSources = sources.join('\n');
  return inflationTerms.some(({ re }) => re.test(text) && !re.test(joinedSources));
}

export type PrepGroundBank = {
  readonly technologyKeys: ReadonlySet<string>;
  readonly factTextOf: ReadonlyMap<string, string>;
  readonly factSourcesOf: ReadonlyMap<string, ReadonlyArray<string>>;
};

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
  if (!isCleanFitText(params.text, params.avoidTerms)) {
    return false;
  }
  if (namesUnconfirmed(params.text, params.bank.technologyKeys, params.missingTechs)) {
    return false;
  }
  const citedTexts = params.factIds.map((id) => params.bank.factTextOf.get(id) ?? '');
  if (citedTexts.some((item) => item === '')) {
    return false;
  }
  const factNumbers = new Set(citedTexts.flatMap(numbersIn));
  if (!numbersIn(params.text).every((number) => factNumbers.has(number))) {
    return false;
  }
  const citedSources = params.factIds.flatMap((id) => params.bank.factSourcesOf.get(id) ?? []);
  if (claimProblem(params.text, citedSources) !== null) {
    return false;
  }
  if (hasUnbackedInflation(params.text, citedSources)) {
    return false;
  }
  const { shared, total, sourceCount } = sharedStemStats(params.text, citedTexts);
  if (total === 0) {
    return false;
  }
  const minShared = Math.min(2, sourceCount, total);
  return shared >= minShared && shared / total >= 0.3;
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
  if (!isCleanFitText(problem, avoidTerms) || !isCleanFitText(evidence, avoidTerms)) {
    return false;
  }
  const postingNumbers = new Set(postingSources.flatMap(numbersIn));
  if (
    !numbersIn(problem).every((n) => postingNumbers.has(n)) ||
    !numbersIn(evidence).every((n) => postingNumbers.has(n))
  ) {
    return false;
  }
  if (
    claimProblem(problem, postingSources) !== null ||
    claimProblem(evidence, postingSources) !== null
  ) {
    return false;
  }
  const ev = sharedStemStats(evidence, postingSources);
  if (ev.total === 0 || ev.shared < Math.min(2, ev.total) || ev.shared / ev.total < 0.4) {
    return false;
  }
  const pr = sharedStemStats(problem, postingSources);
  return pr.total > 0 && pr.shared >= Math.min(2, pr.total) && pr.shared / pr.total >= 0.35;
}
