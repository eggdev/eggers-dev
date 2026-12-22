import * as Technologies from '@repo/bank/contract/technologies';

/**
 * The grounding check of a rewording: whether a new text says only what its
 * sources say. A resume line passes it against the facts it names, and a
 * suggestion of the writing coach passes it against the text and the facts
 * of its project. A rewording may change the order, the words and the
 * length of its sources. It may not add a number, a date, a title, an
 * employer or another name, a technology, or a word that the sources do not
 * hold, past a short list of plain verbs and joining words. Decision 0013
 * states the rule.
 *
 * The check is strict on purpose: a fine rewording that it refuses costs a
 * suggestion, and an invented claim that it passes costs the owner's trust.
 * It reads words, not meaning, so the owner still reads each suggestion
 * before it changes anything.
 */

/** Text with its whitespace collapsed and its curly quotes made straight. */
export function normalized(text: string): string {
  return text
    .replaceAll(/[‘’]/gu, "'")
    .replaceAll(/[“”]/gu, '"')
    .replaceAll(/\s+/gu, ' ')
    .trim();
}

const numberPattern = /\p{N}+(?:[.,]\p{N}+)*/gu;

/** The numbers of a text, with the commas of thousands taken out, so "1,200" and "1200" match. */
function numbersOf(text: string): Set<string> {
  return new Set((text.match(numberPattern) ?? []).map((value) => value.replaceAll(',', '')));
}

/** Words that state a quantity, a multiple or a time. Each one needs a source that says it. */
const quantityWords = new Set([
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'hundred',
  'hundreds',
  'thousand',
  'thousands',
  'million',
  'millions',
  'billion',
  'billions',
  'dozen',
  'dozens',
  'half',
  'halved',
  'double',
  'doubled',
  'triple',
  'tripled',
  'twice',
  'tenfold',
  'percent',
  'january',
  'february',
  'march',
  'april',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
  'quarter',
  'year',
  'years',
  'month',
  'months',
  'week',
  'weeks',
  'day',
  'days',
]);

/**
 * Words of a job title or of rank. A rewording that adds one gives the owner
 * a title or a lead they did not state.
 */
const titleWords = new Set([
  'senior',
  'staff',
  'principal',
  'lead',
  'led',
  'leading',
  'head',
  'director',
  'manager',
  'managed',
  'managing',
  'architect',
  'founder',
  'cofounder',
  'chief',
  'vp',
  'cto',
  'ceo',
  'owner',
  'owned',
  'mentored',
  'supervised',
  'spearheaded',
]);

/**
 * Words that lower the owner's part in the work. A text that holds one keeps
 * one: only the owner can say what they did themselves.
 */
const sharedWords =
  /\b(?:help(?:ed|ing|s)?|assist(?:ed|ing|s)?|contribut(?:ed|ing|es?)|participat(?:ed|ing|es?)|support(?:ed|ing|s)?|involved|part of)\b/iu;

/** Words of the first person singular. A rewording may not put "I" where the text says "we". */
const singular = /\b(?:i|me|my|mine|myself)\b/iu;

/** Words that turn a sentence around. A text that holds one keeps one. */
const negation = /\b(?:not|no|never|without|none|nor)\b|n't\b/iu;

/** Words that join and frame, which say nothing on their own. A rewording may use them freely. */
const joiningWords = new Set(
  `a an the and or but of in on at for to from by with as that this these those it its was were is are be been being has have had which who whom whose what when where while than then into onto over under after before during through across per each every all both also so such their there they them we our us his her he she you your via within out up down off about against between among using use used`.split(
    ' ',
  ),
);

/**
 * Plain verbs of doing that a rewording may use to open an X-Y-Z line,
 * "accomplished X as measured by Y, by doing Z". Each one says what was
 * done, not how much, nor in what rank. Verbs of leading are left out on
 * purpose: they are in `titleWords`.
 */
export const plainVerbs = [
  'built',
  'created',
  'designed',
  'wrote',
  'rewrote',
  'shipped',
  'delivered',
  'implemented',
  'introduced',
  'launched',
  'migrated',
  'moved',
  'replaced',
  'removed',
  'made',
  'set',
  'ran',
  'defined',
  'measured',
  'tested',
  'fixed',
  'found',
  'chose',
  'added',
  'turned',
  'resulting',
  'measured',
  'doing',
  'accomplished',
  'achieved',
] as const;

const allowedWords = new Set<string>([...joiningWords, ...plainVerbs]);

/** The words of a text in lower case, with an apostrophe's tail taken off. */
function wordsOf(text: string): string[] {
  return (
    normalized(text)
      .toLowerCase()
      .match(/[\p{L}][\p{L}'-]*/gu) ?? []
  ).map((word) => word.replace(/'s?$/u, ''));
}

const suffixes = [
  'ations',
  'ation',
  'ments',
  'ment',
  'ings',
  'ing',
  'ies',
  'ied',
  'ed',
  'es',
  's',
  'ly',
];

/** A rough stem of a word, so "migrated" and "migration" meet: the word less its common ending. */
function stemOf(word: string): string {
  for (const suffix of suffixes) {
    if (word.length - suffix.length >= 3 && word.endsWith(suffix)) {
      return word.slice(0, -suffix.length);
    }
  }
  return word;
}

/** The stems of the sources, and a way to ask whether a word is among them. */
function vocabularyOf(sources: ReadonlyArray<string>) {
  const words = new Set(sources.flatMap(wordsOf));
  const stems = new Set([...words].map(stemOf));
  const prefixes = new Set(
    [...stems].filter((stem) => stem.length >= 5).map((stem) => stem.slice(0, 5)),
  );
  return (word: string) => {
    if (words.has(word)) {
      return true;
    }
    const stem = stemOf(word);
    return stems.has(stem) || (stem.length >= 5 && prefixes.has(stem.slice(0, 5)));
  };
}

/** The words of a text that open with a capital letter, past the first word of each sentence. */
function namesOf(text: string): string[] {
  const names: string[] = [];
  for (const sentence of normalized(text).split(/(?<=[.!?:;])\s+|\n/u)) {
    const words = sentence.match(/[\p{L}\p{N}][\p{L}\p{N}.'&+-]*/gu) ?? [];
    for (const word of words.slice(1)) {
      if (/^\p{Lu}/u.test(word) && word !== 'I' && !word.startsWith("I'")) {
        names.push(word.replace(/[.']+$/u, '').toLowerCase());
      }
    }
  }
  return names;
}

/**
 * Why `text` is not a rewording of `sources`, one short sentence for each
 * thing it adds, or [] when it says nothing past them. `original` is the
 * text being reworded, one of the sources: the rewording must keep its
 * first person, its negation and its shared credit.
 */
export function groundingProblems(
  text: string,
  sources: ReadonlyArray<string>,
  original: string,
): string[] {
  const problems: string[] = [];
  const said = normalized(text);
  const all = sources.map(normalized).join('\n');
  if (said === '') {
    return ['It is empty.'];
  }
  const known = numbersOf(all);
  for (const value of numbersOf(said)) {
    if (!known.has(value)) {
      problems.push(`It adds the number ${value}.`);
    }
  }
  const sourceTechnologies = new Set(
    Technologies.findTechnologies([all]).map((match) => match.key),
  );
  for (const match of Technologies.findTechnologies([said])) {
    if (!sourceTechnologies.has(match.key)) {
      problems.push(`It adds the technology ${match.name}.`);
    }
  }
  const holds = vocabularyOf(sources);
  const sourceNames = new Set(wordsOf(all));
  for (const name of new Set(namesOf(said))) {
    if (!sourceNames.has(name) && !holds(name)) {
      problems.push(`It adds the name "${name}".`);
    }
  }
  for (const word of new Set(wordsOf(said))) {
    if (holds(word)) {
      continue;
    }
    if (quantityWords.has(word)) {
      problems.push(`It adds "${word}", a quantity or a date.`);
    } else if (titleWords.has(word)) {
      problems.push(`It adds "${word}", a title or a lead.`);
    } else if (!allowedWords.has(word)) {
      problems.push(`It adds the word "${word}".`);
    }
  }
  if (singular.test(said) && !singular.test(original)) {
    problems.push('It puts "I" where the text does not.');
  }
  if (negation.test(original) && !negation.test(said)) {
    problems.push('It drops a "not".');
  }
  if (sharedWords.test(original) && !sharedWords.test(said)) {
    problems.push('It drops the shared credit, such as "helped".');
  }
  return problems;
}

/** Whether `text` says nothing past `sources`. See `groundingProblems`. */
export function isGrounded(
  text: string,
  sources: ReadonlyArray<string>,
  original: string,
): boolean {
  return groundingProblems(text, sources, original).length === 0;
}
