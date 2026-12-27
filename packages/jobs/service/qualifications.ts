import * as Technologies from '@repo/bank/contract/technologies';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import type {
  EvidenceStatus,
  FitDuty,
  FitQualification,
  QualificationKind,
} from '@repo/jobs/contract/fit-checks';
import * as Jobs from '@repo/jobs/contract/jobs';
import type { BankRecords } from '@repo/jobs/service/fit';
import type { TechnologyEvidence } from '@repo/jobs/service/fit-technologies';
import * as Level from '@repo/jobs/service/level';

/**
 * The required and the preferred qualifications of a posting, and its
 * duties: the lines under "Responsibilities" or "What you'll do". The posting's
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
const dutyHeading =
  /^(?:(?:key |main |core |your )?responsibilities|what you(?:'ll| will)? (?:do|be doing|work on|own)|in this role(?:,? you(?:'ll| will))?|day[- ]to[- ]day|a day in the life|your (?:role|impact|mission)|(?:the work|you will|you'll)$)\b/iu;
const otherHeading =
  /^(?:the role|about (?:us|the (?:role|team|company|job))|benefits|perks|compensation|pay|salary|how to apply|why (?:join|us|work)|our (?:values|team|mission)|location|what we offer)\b/iu;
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
  /** The lines under the responsibilities. A split from before the duties has none. */
  readonly duties?: ReadonlyArray<string>;
};

/**
 * The lines of a posting under its required, its preferred and its duty
 * headings. A line outside the duties that says it is "a plus" or
 * "preferred" counts as preferred.
 */
export function postingSectionsOf(posting: string): PostingSections {
  const required: string[] = [];
  const preferred: string[] = [];
  const duties: string[] = [];
  let section: QualificationKind | 'duty' | 'other' = 'other';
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
    } else if (isHeading(line) && dutyHeading.test(heading)) {
      section = 'duty';
    } else if (isHeading(line) && (otherHeading.test(heading) || line.endsWith(':'))) {
      section = 'other';
    } else if (section === 'duty') {
      duties.push(line);
    } else if (section === 'preferred' || preferredInline.test(line)) {
      preferred.push(line);
    } else if (section === 'required') {
      required.push(line);
    }
  }
  return { required, preferred, duties };
}

/** The sections as lines of the prompt, so the model reads the posting's own split. */
export function sectionLinesOf(sections: PostingSections): ReadonlyArray<string> {
  const duties = sections.duties ?? [];
  if (sections.required.length === 0 && sections.preferred.length === 0 && duties.length === 0) {
    return [
      'The studio found no heading of required or preferred qualifications or of duties in the posting.',
    ];
  }
  return [
    "The studio found these lines under the posting's headings. Use this split.",
    ...sections.required.map((line) => `- Required: ${line}`),
    ...sections.preferred.map((line) => `- Preferred: ${line}`),
    ...duties.map((line) => `- Duty: ${line}`),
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
  most: number = FitChecks.fitCheckLimits.qualifications,
): ReadonlyArray<FitQualification> {
  const seen = new Set<string>();
  const kept: FitQualification[] = [];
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
    .slice(0, most);
}

/** A duty of the model, before the check. */
export type DutyAnswer = Omit<QualificationAnswer, 'kind'>;

/**
 * The duties as the studio keeps them, by the rules of
 * `checkedQualifications`: a number must stand in the posting, "found" needs
 * a fact the bank holds and no unconfirmed technology, a missing one cites no
 * fact, and repeats are dropped. A duty that restates a qualification the
 * rating keeps is dropped too, so no point counts twice.
 */
export function checkedDuties(
  answers: ReadonlyArray<DutyAnswer>,
  check: QualificationCheck,
  qualifications: ReadonlyArray<FitQualification> = [],
): ReadonlyArray<FitDuty> {
  const known = new Set(qualifications.map((item) => item.text.toLowerCase()));
  return checkedQualifications(
    answers.map((answer) => ({ ...answer, kind: 'required' })),
    { ...check, sections: { required: [], preferred: [] } },
    FitChecks.fitCheckLimits.duties + known.size,
  )
    .filter((item) => !known.has(item.text.toLowerCase()))
    .map(({ text, status, factIds }) => ({ text, status, factIds }))
    .slice(0, FitChecks.fitCheckLimits.duties);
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

const highProficiencyRe =
  /\b(?:strong|deep|expert(?:ise)?|mastery|proficient|proficiency|extensive|advanced|production|principal|staff|architect(?:ure|ing)?|lead(?:ing)?|senior)\b/iu;

const yearsInQualRe = /\b(\d{1,2})\s*\+?\s*(?:-\s*\d{1,2}\s*)?(?:or more\s+)?years?\b/giu;

const inlineRequiredRe =
  /\b(?:requires?|required|must\s+have|needs?|minimum\s+of|at\s+least\s+\d+\+?\s+years?|strong\s+\w+\s+proficiency|proficiency\s+(?:in|with)|expertise\s+(?:in|with))\b/iu;

const techAlternativeCueRe = /\b(?:or|either|such\s+as|e\.g\.|for\s+example)\b|\/(?=\s*[A-Za-z])/iu;

const pureTechFillerWords = new Set(
  [
    'a an and any as at ability advanced app application applications apps backend background',
    'bonus build building code codebase comfortable deep demonstrated design developing',
    'development ecosystem engineer engineering experience experienced expert expertise extensive',
    'familiar familiarity for framework frameworks frontend full hands have high in including is',
    'knowledge language languages level libraries library maintain maintaining management mastery',
    'minimum modern monorepo must nice of on or plus preferred production proficiency proficient',
    'proven required requires senior shipping skill skills solid stack state strong such suite',
    'test testing the to tool tooling tools using web with work working write writing year years',
  ]
    .join(' ')
    .split(' '),
);

function yearsAskedInLine(line: string): number | undefined {
  const values = [...line.matchAll(yearsInQualRe)]
    .map((match) => Number(match[1]))
    .filter((value) => value > 0 && value <= 30);
  return values.length > 0 ? Math.max(...values) : undefined;
}

function isAlternativeTechLine(line: string, techs: ReadonlyArray<Technologies.TechnologyMatch>) {
  if (techs.length < 2) {
    return false;
  }
  const lower = line.toLowerCase();
  const indexes = techs
    .map((tech) => lower.indexOf(tech.name.toLowerCase()))
    .filter((index) => index >= 0);
  if (indexes.length < 2) {
    return techAlternativeCueRe.test(line);
  }
  const span = line.slice(Math.min(...indexes), Math.max(...indexes) + 20);
  return techAlternativeCueRe.test(span);
}

function isPureTechLine(line: string, techs: ReadonlyArray<Technologies.TechnologyMatch>): boolean {
  let remaining = line;
  for (const tech of techs) {
    const escaped = tech.name.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
    remaining = remaining.replaceAll(new RegExp(escaped, 'giu'), ' ');
  }
  const leftover = remaining
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((word) => word.length > 1 && !pureTechFillerWords.has(word));
  return leftover.length === 0;
}

function inlineRequirementLines(posting: string): ReadonlyArray<string> {
  const out: string[] = [];
  for (const chunk of posting.split(/(?<=[.!?])\s+|\n+/u)) {
    const line = cleanLine(chunk);
    if (
      line === '' ||
      preferredInline.test(line) ||
      !inlineRequiredRe.test(line) ||
      (Technologies.findTechnologies([line]).length === 0 && yearsAskedInLine(line) === undefined)
    ) {
      continue;
    }
    out.push(line);
  }
  return out;
}

function evaluateQuickLine(
  line: string,
  kind: QualificationKind,
  evidenceByKey: ReadonlyMap<string, TechnologyEvidence>,
  careerYears: number | undefined,
): FitQualification {
  const text = line.slice(0, Jobs.jobsLimits.fitLine).trim();
  const askedYears = yearsAskedInLine(text);
  const lineTechs = Technologies.findTechnologies([text]);
  const matchedEvidence = lineTechs.map((match) => evidenceByKey.get(match.key));
  const alternative = isAlternativeTechLine(text, lineTechs);
  const missingTech =
    lineTechs.length > 0 &&
    (alternative
      ? matchedEvidence.every((item) => !item || item.level === 'missing')
      : matchedEvidence.some((item) => !item || item.level === 'missing'));
  const missingYears =
    askedYears !== undefined && careerYears !== undefined && careerYears < askedYears;

  if (missingTech || missingYears) {
    return { kind, text, status: 'missing', factIds: [] };
  }

  const needsDeep = highProficiencyRe.test(text) || askedYears !== undefined;
  const satisfiedTech = (item: TechnologyEvidence | undefined) =>
    item !== undefined &&
    item.proficiencyFactIds.length > 0 &&
    (needsDeep ? item.level === 'deep' : item.level === 'deep' || item.level === 'working');

  const techsProven =
    lineTechs.length > 0 &&
    (alternative ? matchedEvidence.some(satisfiedTech) : matchedEvidence.every(satisfiedTech));

  if (techsProven && isPureTechLine(text, lineTechs)) {
    const factIds = [
      ...new Set(
        matchedEvidence.filter(satisfiedTech).flatMap((item) => item?.proficiencyFactIds ?? []),
      ),
    ].slice(0, 3);
    if (factIds.length > 0) {
      return { kind, text, status: 'found', factIds };
    }
  }

  return { kind, text, status: 'unclear', factIds: [] };
}

/**
 * Deterministic preliminary qualification checks for quick screens, without an
 * LLM call. Extracts required and preferred lines from posting headings (or
 * explicit requirement sentences when no heading exists), marks missing
 * required technologies or years as `'missing'`, marks proven technology-only
 * lines as `'found'` with real bank fact IDs, and leaves unverified prose or
 * mention-only technologies as `'unclear'`.
 */
export function quickQualificationsOf(
  posting: string,
  evidence: ReadonlyArray<TechnologyEvidence>,
  bank: BankRecords,
  at: Date,
): ReadonlyArray<FitQualification> {
  const sections = postingSectionsOf(posting);
  const requiredLines =
    sections.required.length > 0 ? sections.required : inlineRequirementLines(posting);
  const evidenceByKey = new Map(evidence.map((item) => [item.key, item]));
  const careerYears = Level.careerYearsOf(bank.roles, at);
  const seen = new Set<string>();
  const out: FitQualification[] = [];
  const push = (kind: QualificationKind, lines: ReadonlyArray<string>) => {
    for (const raw of lines) {
      const text = raw.slice(0, Jobs.jobsLimits.fitLine).trim();
      const key = text.toLowerCase();
      if (text === '' || seen.has(key)) {
        continue;
      }
      seen.add(key);
      out.push(evaluateQuickLine(text, kind, evidenceByKey, careerYears));
      if (out.length >= FitChecks.fitCheckLimits.qualifications) {
        return;
      }
    }
  };
  push('required', requiredLines);
  push('preferred', sections.preferred);
  return out;
}
