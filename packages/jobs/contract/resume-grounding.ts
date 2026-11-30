import { resumeLimits } from '@repo/jobs/contract/resume';
import type { Resume } from '@repo/jobs/contract/resume';

type Line = Resume['lines'][number];

/**
 * How a line may quote a fact. `sentences`: one or more whole sentences, as
 * the model must quote them. `prefix`: the start of a sentence, cut at a word
 * end, as the owner may shorten a line. A stored line passes `prefix`.
 */
export type Extract = 'sentences' | 'prefix';

/** Text with its whitespace collapsed and its curly quotes made straight. Both sides of a match use it. */
export function normalized(text: string): string {
  return text
    .replaceAll(/[‘’]/gu, "'")
    .replaceAll(/[“”]/gu, '"')
    .replaceAll(/\s+/gu, ' ')
    .trim();
}

const numbers = /[+\-−]?\p{N}+(?:[.,]\p{N}+)*/gu;
const sentenceEnd = /[.!?]["')\]]*$/u;

/** Each number of the passage is a whole number of the fact, with its sign. */
const numbersKept = (fact: string, text: string) => {
  const known = new Set(fact.match(numbers));
  return (text.match(numbers) ?? []).every((value) => known.has(value));
};

/** The passage starts the fact, or starts a sentence of it. */
const startsSentence = (fact: string, at: number) =>
  at === 0 || /[.!?]["')\]]* $/u.test(fact.slice(0, at));

/** The passage ends the fact, or ends a sentence of it. */
const endsSentence = (fact: string, end: number) =>
  end === fact.length || (sentenceEnd.test(fact.slice(0, end)) && fact[end] === ' ');

/** The passage ends at a word end, and a number at its end is whole: not 1 of "1 999", 10 of "10–20%" or 40 of "40%". */
function endsCleanly(fact: string, text: string, end: number) {
  const rest = fact.slice(end);
  return /\p{N}$/u.test(text) ? !/^(?:\S| \p{N})/u.test(rest) : !/^[\p{L}\p{N}]/u.test(rest);
}

/** A number that opens the passage is not the tail of a ratio, range, bound or spaced number in the fact. */
function firstNumberWhole(fact: string, text: string, at: number) {
  const first = /[+\-−]?\p{N}/u.exec(text);
  if (first?.index !== 0) {
    return true;
  }
  const before = fact[at + first.index - 1] ?? '';
  const twoBefore = fact[at + first.index - 2] ?? '';
  return !/[/–−<>~≤≥+-]/u.test(before) && !(before === ' ' && /\p{N}/u.test(twoBefore));
}

/** Whether `text` is a passage of `fact` that `extract` allows. Both are normalized. */
function passageOf(fact: string, text: string, extract: Extract) {
  if (!text || !numbersKept(fact, text)) {
    return false;
  }
  for (let at = fact.indexOf(text); at >= 0; at = fact.indexOf(text, at + 1)) {
    const end = at + text.length;
    const ends = extract === 'sentences' ? endsSentence(fact, end) : endsCleanly(fact, text, end);
    if (startsSentence(fact, at) && firstNumberWhole(fact, text, at) && ends) {
      return true;
    }
  }
  return false;
}

/**
 * The line as the server stores it: normalized text, and only the cited
 * facts that hold it as a passage, each once. Null when a cited fact is not
 * in the bank, or no cited fact holds the text.
 */
export function citedLine(
  line: Line,
  facts: ReadonlyMap<string, string>,
  extract: Extract,
): Line | null {
  const text = normalized(line.text);
  const ids = [...new Set(line.factIds)];
  if (text.length > resumeLimits.line || ids.some((id) => !facts.has(id))) {
    return null;
  }
  const factIds = ids.filter((id) => passageOf(normalized(facts.get(id) ?? ''), text, extract));
  return factIds.length > 0 ? { part: line.part, text, factIds } : null;
}

/**
 * Whether the current bank still supports a stored line: each fact it cites
 * is in the bank and holds its text as the start of a sentence. The screen,
 * copy and print show only such lines.
 */
export function groundedLine(line: Line, facts: ReadonlyMap<string, string>): boolean {
  return citedLine(line, facts, 'prefix')?.factIds.length === new Set(line.factIds).size;
}
