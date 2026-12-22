import * as Technologies from '@repo/bank/contract/technologies';

/**
 * The rules of a reworded resume line that need no model: each number,
 * amount, technology, name, acronym, month and title in the line stands in
 * its sources. `resume-grounding.ts` gives the sources and runs these rules
 * with the quote rule; see docs/contributing/architecture/resume-check.md.
 */

/** Text with its whitespace collapsed and its curly quotes made straight. Both sides of a match use it. */
export function normalized(text: string): string {
  return text
    .replaceAll(/[‘’]/gu, "'")
    .replaceAll(/[“”]/gu, '"')
    .replaceAll(/\s+/gu, ' ')
    .trim();
}

/** The names of each month, short and long, as a line or a source may write them. */
export const monthNames = [
  ['jan', 'january'],
  ['feb', 'february'],
  ['mar', 'march'],
  ['apr', 'april'],
  ['may', 'may'],
  ['jun', 'june'],
  ['jul', 'july'],
  ['aug', 'august'],
  ['sep', 'september', 'sept'],
  ['oct', 'october'],
  ['nov', 'november'],
  ['dec', 'december'],
] as const;

/** The digits of the number words a line may use for a number, and the reverse. */
const numberWords: Readonly<globalThis.Record<string, string>> = {
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  eleven: '11',
  twelve: '12',
  fifteen: '15',
  twenty: '20',
  thirty: '30',
  forty: '40',
  fifty: '50',
  hundred: '100',
};

/** Words that state an amount without a digit. Each must stand in the sources itself. */
const amountWords =
  /^(?:doubl\w*|tripl\w*|quadrupl\w*|twice|half|halv\w*|(?:two|three|four|five|ten|hundred)fold|dozens?)$/u;

const magnitudes: Readonly<globalThis.Record<string, string>> = {
  k: 'k',
  thousand: 'k',
  m: 'm',
  mm: 'm',
  million: 'm',
  b: 'b',
  bn: 'b',
  billion: 'b',
  '%': '%',
  percent: '%',
  x: 'x',
  '×': 'x',
  times: 'x',
};

const amount =
  /(?<![\p{L}\p{N}])((?:[A-Z]{1,3})?[$€£¥])?(\p{N}+(?:[.,]\p{N}+)*)(?:\s?(thousand|million|billion|percent|times)\b|(k|mm|m|bn|b|x|×|%))?(?![\p{L}\p{N}]|[.,]\p{N})/giu;

/** Each amount of a text as currency, digits and magnitude, such as "$|5|m" for "$5M" or "|40|%" for "40 percent". */
function amountsOf(text: string): ReadonlyArray<string> {
  const found = [...text.matchAll(amount)].map(([, currency = '', digits = '', word, mark]) => {
    const unit = magnitudes[(word ?? mark ?? '').toLowerCase()] ?? '';
    return `${currency.toUpperCase()}|${digits.replaceAll(',', '')}|${unit}`;
  });
  const spelled = [...text.toLowerCase().matchAll(/\p{L}+/gu)].flatMap(([word]) => {
    const digits = numberWords[word];
    return digits ? [`|${digits}|`] : [];
  });
  return [...found, ...spelled];
}

/** Whether each amount of the line stands in the sources: the same digits and magnitude, and the same currency when the line names one. */
function amountProblem(text: string, sources: string): string | null {
  const known = amountsOf(sources);
  const bare = new Set(known.map((value) => value.replace(/^[^|]*/u, '')));
  for (const said of amountsOf(text)) {
    if (!known.includes(said) && !(said.startsWith('|') && bare.has(said))) {
      const [currency, digits, unit] = said.split('|');
      return `“${currency ?? ''}${digits ?? ''}${unit ?? ''}” is not in the facts behind this line.`;
    }
  }
  return null;
}

/**
 * Terms of a posting that name what a source may say in other words, each
 * group one thing. A line may use any term of a group whose other term stands
 * in its sources, such as the posting's "CI/CD" for a fact's "deploy
 * pipeline". The model's check still reads the line.
 */
const sameThings: ReadonlyArray<ReadonlyArray<string>> = [
  [
    'CI/CD',
    'CI',
    'CD',
    'continuous integration',
    'continuous delivery',
    'continuous deployment',
    'deploy pipeline',
    'deployment pipeline',
    'release pipeline',
    'build pipeline',
  ],
  ['SRE', 'site reliability'],
  ['ML', 'machine learning'],
  ['AI', 'artificial intelligence'],
  ['UI', 'user interface'],
  ['UX', 'user experience'],
  ['QA', 'quality assurance'],
  ['SaaS', 'software as a service'],
];

const standsInPatterns = new Map<string, RegExp>();
const maxStandsInPatterns = 4096;

/** Whether a term stands in a lower-cased text on word boundaries. */
function standsInLower(lowerText: string, term: string) {
  const lowerTerm = term.toLowerCase();
  if (!lowerText.includes(lowerTerm)) {
    return false;
  }
  let pattern = standsInPatterns.get(lowerTerm);
  if (!pattern) {
    const escaped = lowerTerm.replaceAll(/[.*+?^${}()|[\]\\/]/gu, String.raw`\$&`);
    pattern = new RegExp(String.raw`(?<![\p{L}\p{N}])${escaped}(?:'?s)?(?![\p{L}\p{N}])`, 'u');
    if (standsInPatterns.size < maxStandsInPatterns) {
      standsInPatterns.set(lowerTerm, pattern);
    }
  }
  return pattern.test(lowerText);
}

/** Words that state a title or a rank, which must stand in the sources even in lower case. */
const titleWords = new Set([
  'senior',
  'sr',
  'staff',
  'principal',
  'manager',
  'director',
  'architect',
  'founder',
  'cofounder',
  'co-founder',
  'vice',
  'chief',
  'head',
]);
const months = new Set<string>(monthNames.flat());

/** Lowercase "architect" and "head" may be verbs only before an object determiner, never as job titles. */
const usesTitleAsVerb = (word: string, line: string, at: number) =>
  (word === 'architect' || word === 'head') &&
  /(?:^|\s)(?:to|will|can|helped)\s+$/iu.test(line.slice(0, at)) &&
  /^\s+(?:the|a|an|our|their|its|this|that|these|those|new)\b/iu.test(line.slice(at + word.length));

/** Where each sentence of a line starts: the start, and after a stop, a colon, a semicolon or a dash. */
const sentenceStart = (text: string, at: number) =>
  at === 0 || /(?:[.!?:;]|\s[–—-])\s+$/u.test(text.slice(0, at));

/**
 * Whether a word of a line states a name: a proper noun, an acronym, a
 * product, a month or a title. A capital that opens a sentence is no sign,
 * but an acronym, a mixed case or a mark such as "." or "/" is.
 */
function namesSomething(word: string, opensSentence: boolean) {
  const lower = word.toLowerCase();
  if (titleWords.has(lower) || (months.has(lower) && /^\p{Lu}/u.test(word))) {
    return true;
  }
  if (/^\p{N}[\p{N}.,]*(?:k|mm|m|bn|b|x|%)?$/iu.test(word) || word === 'I') {
    return false;
  }
  const marked = /[\p{N}./+#&]/u.test(word) || /\p{Ll}\p{Lu}/u.test(word);
  const acronym = /^\p{Lu}{2,}s?$/u.test(word);
  return marked || acronym || (/^\p{Lu}/u.test(word) && !opensSentence);
}

/** Slash compounds need a source for every part. Hyphens alone do not make a name. */
function needsSource(word: string, opens: boolean, held: (part: string) => boolean) {
  if (titleWords.has(word.toLowerCase())) {
    return true;
  }
  const slash = word.includes('/');
  return word
    .split(/[-/]/u)
    .some((part, index) => (slash || namesSomething(part, opens && index === 0)) && !held(part));
}

/** The words of a text, with where each starts. A word keeps inner marks, as "Node.js", "CI/CD" and "C++" do. */
const words = (text: string) =>
  [...text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}.+#/&'’-]*[\p{L}\p{N}+#]|[\p{L}\p{N}]/gu)].map(
    (match) => ({ word: match[0].replace(/['’]s$/u, ''), at: match.index }),
  );

/** A catalog term without its mark of exact case. */
const plain = (term: string) => term.replace(/^=/u, '');

/**
 * The technology of the line that its sources do not hold, or null. A
 * catalog technology must be in the sources. A spelling of it, such as K8s
 * for Kubernetes, needs one of its spellings there. A related product, such
 * as EKS or AKS for Kubernetes, needs that product itself: a fact about AKS
 * never lets a line say EKS, or Kubernetes.
 */
function technologyProblem(
  lowerLine: string,
  lowerSource: string,
  said: ReturnType<typeof Technologies.findTechnologies>,
  known: ReturnType<typeof Technologies.findTechnologies>,
): string | null {
  const keys = new Set(known.map((match) => match.key));
  for (const match of said) {
    if (!keys.has(match.key)) {
      return match.name;
    }
    const entry = Technologies.catalogEntryOf(match.name);
    if (!entry) {
      continue;
    }
    const spellings = [entry.name, ...entry.aliases].map(plain);
    const related = entry.related
      .map(plain)
      .find((term) => standsInLower(lowerLine, term) && !standsInLower(lowerSource, term));
    if (related) {
      return related;
    }
    const spelled = spellings.find((term) => standsInLower(lowerLine, term));
    if (spelled && !spellings.some((term) => standsInLower(lowerSource, term))) {
      return spelled;
    }
  }
  return null;
}

const awardWinClaim =
  /\b(?:(?:sports\s+)?emmy|award|oscar|grammy|pulitzer|webby|peabody)[\s–—-]+(?:winning|winner)\b|\b(?:won|winner\s+of)\b[^.\n]{0,48}\b(?:emmy|award|prize|medal)\b/iu;

const awardProblem = (line: string, source: string) =>
  awardWinClaim.test(line) && !awardWinClaim.test(source)
    ? 'The facts behind this line do not say this award was won.'
    : null;

const coveredWordsOf = (
  lowerLine: string,
  lowerSource: string,
  said: ReturnType<typeof Technologies.findTechnologies>,
) => {
  const covered = new Set<string>();
  const cover = (term: string) => {
    for (const { word } of words(term)) {
      covered.add(word.toLowerCase());
    }
  };
  for (const match of said) {
    const entry = Technologies.catalogEntryOf(match.name);
    for (const term of [match.name, ...(entry?.aliases ?? []), ...(entry?.related ?? [])]) {
      if (standsInLower(lowerLine, term.replace(/^=/u, ''))) {
        cover(term.replace(/^=/u, ''));
      }
    }
  }
  for (const group of sameThings) {
    const terms = group.filter((term) => standsInLower(lowerLine, term));
    if (terms.length > 0 && group.some((term) => standsInLower(lowerSource, term))) {
      for (const term of terms) {
        cover(term);
      }
    }
  }
  return covered;
};

/**
 * Why the sources do not hold the line, or null when they do. Each number
 * and amount word, each catalog technology, and each name, acronym, month and
 * title must stand in the sources, or be another term of the same thing
 * (`sameThings`). The check cannot read meaning, such as a line that drops a
 * "not": the model's check does.
 */
export function claimProblem(text: string, sources: ReadonlyArray<string>): string | null {
  const line = normalized(text);
  const source = sources.join('\n');
  const quickProblem = awardProblem(line, source) ?? amountProblem(line, source);
  if (quickProblem) {
    return quickProblem;
  }
  const lowerLine = line.toLowerCase();
  const lowerSource = source.toLowerCase();
  const said = Technologies.findTechnologies([line]);
  const unsaid =
    said.length === 0
      ? null
      : technologyProblem(lowerLine, lowerSource, said, Technologies.findTechnologies(sources));
  if (unsaid) {
    return `“${unsaid}” is not in the facts behind this line.`;
  }
  const covered = coveredWordsOf(lowerLine, lowerSource, said);
  const held = (word: string) => {
    const lowerWord = word.toLowerCase();
    return (
      covered.has(lowerWord) ||
      monthNames
        .find((names) => names.some((name) => name === lowerWord))
        ?.some((name) => standsInLower(lowerSource, name)) ||
      standsInLower(lowerSource, word) ||
      (word.endsWith('s') && standsInLower(lowerSource, word.slice(0, -1)))
    );
  };
  for (const { word, at } of words(line)) {
    if (amountWords.test(word.toLowerCase()) && !standsInLower(lowerSource, word)) {
      return `“${word}” is not in the facts behind this line.`;
    }
    if (held(word) || usesTitleAsVerb(word, line, at)) {
      continue;
    }
    if (needsSource(word, sentenceStart(line, at), held)) {
      return `“${word}” is not in the facts behind this line.`;
    }
  }
  return null;
}
