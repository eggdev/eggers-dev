import { fitCheckLimits } from '@repo/jobs/contract/fit-checks';
import type {
  EvidenceStatus,
  FitQualification,
  QualificationKind,
} from '@repo/jobs/contract/fit-checks';

/**
 * The required and the preferred qualifications of a posting. The posting's
 * own headings say which is which ("Requirements", "Minimum
 * qualifications", "Nice to have", "Preferred", "Bonus"), and so does a
 * line that ends "a plus". The model lists the qualifications and the studio
 * holds each one to the section it stands in: the posting's words win over
 * the model's guess. Recruiters read the required ones as a gate and the
 * preferred ones as optional (big-org-recruiter: `amazon/faq-application`,
 * `google/how-we-hire`, `microsoft/hiring-faqs`).
 */

const requiredHeading =
  /^(?:requirements?|(?:minimum|basic|required|key|core)\s+(?:qualifications?|requirements?|skills|experience)|qualifications?|must[- ]haves?|what you(?:'ll| will)? (?:need|bring)|what we(?:'re| are) looking for|who you are|you (?:have|bring|will have)|about you|skills(?: and | & )experience|your experience|experience(?: and | & )skills)\b/iu;
const preferredHeading =
  /^(?:preferred(?:\s+(?:qualifications?|skills|experience|requirements?))?|nice[- ]to[- ]haves?|(?:it(?:'s| is| would be|'d be)\s+)?(?:a\s+)?(?:plus|bonus)(?:es)?(?:\s+points)?|bonus(?:\s+points)?|pluses|extra credit|desired(?:\s+(?:qualifications?|skills))?|good to have|ideally)\b/iu;
const otherHeading =
  /^(?:responsibilities|what you(?:'ll| will) do|the role|about (?:us|the (?:role|team|company|job))|benefits|perks|compensation|pay|salary|how to apply|why (?:join|us|work)|our (?:values|team|mission)|location|what we offer|in this role)\b/iu;
const preferredInline =
  /\b(?:a plus|is a bonus|bonus points|nice to have|preferred|would be great|is an advantage|an advantage)\b/iu;

/** A line of a posting without its bullet and its spaces, with straight quotes. */
const cleanLine = (line: string) =>
  line
    .replaceAll(/[‘’]/gu, "'")
    .replace(/^\s*(?:[-*•·▪◦–—]|\d+[.)])\s*/u, '')
    .replaceAll(/\s+/gu, ' ')
    .trim();

/** Whether a line reads as a heading: at most 5 words, and no sentence. */
const isHeading = (line: string) =>
  line.split(' ').length <= 5 && (line.endsWith(':') || !/[.!?]$/u.test(line));

export type PostingSections = {
  readonly required: ReadonlyArray<string>;
  readonly preferred: ReadonlyArray<string>;
};

/**
 * The lines of a posting under its required and its preferred headings. A
 * line elsewhere that says it is "a plus" or "preferred" counts as preferred.
 */
export function postingSectionsOf(posting: string): PostingSections {
  const required: Array<string> = [];
  const preferred: Array<string> = [];
  let section: QualificationKind | 'other' = 'other';
  for (const raw of posting.split('\n')) {
    const line = cleanLine(raw);
    if (line === '') {
      continue;
    }
    const heading = line.replace(/:$/u, '');
    if (isHeading(line) && preferredHeading.test(heading)) {
      section = 'preferred';
    } else if (isHeading(line) && requiredHeading.test(heading)) {
      section = 'required';
    } else if (isHeading(line) && (otherHeading.test(heading) || line.endsWith(':'))) {
      section = 'other';
    } else if (section === 'preferred' || preferredInline.test(line)) {
      preferred.push(line);
    } else if (section === 'required') {
      required.push(line);
    }
  }
  return { required, preferred };
}

/** The sections as lines of the prompt, so the model reads the posting's own split. */
export function sectionLinesOf(sections: PostingSections): ReadonlyArray<string> {
  if (sections.required.length === 0 && sections.preferred.length === 0) {
    return ['The studio found no heading of required or preferred qualifications in the posting.'];
  }
  return [
    "The studio found these lines under the posting's headings. Use this split.",
    ...sections.required.map((line) => `- Required: ${line}`),
    ...sections.preferred.map((line) => `- Preferred: ${line}`),
  ];
}

/** The words of a text that carry meaning, lower case. */
const wordsOf = (text: string) =>
  new Set(
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}+#.]+/u)
      .filter((word) => word.length > 2),
  );

/** How much of `text` the line holds, from 0 to 1, by its words. */
function overlap(text: string, line: string): number {
  const words = wordsOf(text);
  if (words.size === 0) {
    return 0;
  }
  const held = wordsOf(line);
  return [...words].filter((word) => held.has(word)).length / words.size;
}

/**
 * The kind of a qualification: the section of the line that holds most of
 * its words, when one holds at least 60 percent of them, else the model's.
 */
export function kindOf(
  text: string,
  given: QualificationKind,
  sections: PostingSections,
): QualificationKind {
  const best = (lines: ReadonlyArray<string>) =>
    Math.max(0, ...lines.map((line) => overlap(text, line)));
  const required = best(sections.required);
  const preferred = best(sections.preferred);
  if (Math.max(required, preferred) < 0.6) {
    return given;
  }
  return preferred > required ? 'preferred' : 'required';
}

/** A qualification of the model, before the check. */
export type QualificationAnswer = {
  readonly text: string;
  readonly kind: QualificationKind;
  readonly status: EvidenceStatus;
  readonly facts: ReadonlyArray<string>;
};

/** What the check of the qualifications reads. */
export type QualificationCheck = {
  readonly sections: PostingSections;
  /** The bank's fact IDs of the short IDs a model cites, as `checkedFit` resolves them. */
  readonly factIdsOf: (shorts: ReadonlyArray<string>) => ReadonlyArray<string>;
  /** Whether a text names a technology the owner did not confirm. */
  readonly namesUnconfirmed: (text: string) => boolean;
  /** Whether the posting holds each number of a text. */
  readonly numbersInPosting: (text: string) => boolean;
  readonly fitted: (text: string) => string;
};

/**
 * The qualifications as the studio keeps them. Each text restates the
 * posting, so a number it holds must stand in the posting. The kind follows
 * the posting's headings. "Found" needs at least one fact the bank holds and
 * no technology the owner did not confirm; else it falls to "unclear". A
 * missing one cites no fact. Repeats and empty ones are dropped, and the
 * required ones come first.
 */
export function checkedQualifications(
  answers: ReadonlyArray<QualificationAnswer>,
  check: QualificationCheck,
): ReadonlyArray<FitQualification> {
  const seen = new Set<string>();
  const kept: Array<FitQualification> = [];
  for (const answer of answers) {
    const text = check.fitted(answer.text);
    const key = text.toLowerCase();
    if (text === '' || seen.has(key) || !check.numbersInPosting(text)) {
      continue;
    }
    seen.add(key);
    const factIds = answer.status === 'missing' ? [] : check.factIdsOf(answer.facts);
    const proven = factIds.length > 0 && !check.namesUnconfirmed(text);
    const status: EvidenceStatus = answer.status === 'found' && !proven ? 'unclear' : answer.status;
    kept.push({
      kind: kindOf(text, answer.kind, check.sections),
      text,
      status,
      factIds,
    });
  }
  return kept
    .map((item, position) => ({ item, position }))
    .toSorted(
      (a, b) =>
        Number(a.item.kind === 'preferred') - Number(b.item.kind === 'preferred') ||
        a.position - b.position,
    )
    .map(({ item }) => item)
    .slice(0, fitCheckLimits.qualifications);
}

/**
 * The highest score a rating may keep with these qualifications. A missing
 * required qualification caps it at 6, and more than half of them missing
 * at 4: recruiters read the required ones as a gate, and a strong match
 * does not waive them (big-org-recruiter: `microsoft/hiring-faqs`). A
 * missing preferred one, and an unclear one, cap nothing.
 */
export function scoreCapOf(qualifications: ReadonlyArray<FitQualification>): number {
  const required = qualifications.filter((item) => item.kind === 'required');
  const missing = required.filter((item) => item.status === 'missing').length;
  if (missing === 0) {
    return 10;
  }
  return missing > required.length / 2 ? 4 : 6;
}
