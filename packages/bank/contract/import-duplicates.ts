import type { Role } from '@repo/bank/contract/bank';
import type { Certification, Education } from '@repo/bank/contract/credentials';
import type {
  CheckedProject,
  ImportCertification,
  ImportEducation,
} from '@repo/bank/contract/import';
import { projectsIn } from '@repo/bank/contract/tree';
import type { BankTree } from '@repo/bank/contract/tree';

/*
 * What an import finds in the bank already: a fact that says the same thing,
 * a school or certification the owner has, and the role a block's dates
 * overlap. Each item found arrives unticked in the preview of
 * `import-plan.ts`, and the owner may tick it to add it anyway.
 */

/** The comma of a number in thousands, as in "1,000". */
const thousands = /(?<=\d),(?=\d{3}(?!\d))/gu;

/**
 * A fact's text as two facts compare: lower case, "1,000" as "1000", and
 * each run of punctuation and space one space.
 */
export function normalised(text: string): string {
  return text
    .toLowerCase()
    .replaceAll(thousands, '')
    .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * A name as two names compare: lower case, with no punctuation or space, so
 * "B.Sc" is "BSc" and "Route-planner" is "Route planner".
 */
export const nameForm = (text: string) => text.toLowerCase().replaceAll(/[^\p{L}\p{N}]/gu, '');

/** Words that say nothing alone, left out when two facts compare their words. */
const fillers = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'by',
  'for',
  'from',
  'in',
  'into',
  'its',
  'my',
  'of',
  'on',
  'or',
  'our',
  'that',
  'the',
  'this',
  'to',
  'with',
]);

/**
 * Two facts share most of their words when at least 60% of the words of
 * both are shared (Jaccard), and at least 80% of the shorter one's words are
 * in the longer one. The first keeps a long fact from matching a short one
 * that it contains. The second keeps two short facts that differ in one word
 * that matters, such as "the billing service" and "the search service",
 * apart.
 */
export const sharedWords = { jaccard: 0.6, containment: 0.8 } as const;

/** What a fact compares by: its normal form, its words and its numbers. */
type FactPrint = {
  readonly normal: string;
  readonly words: ReadonlySet<string>;
  readonly numbers: string;
};

/** The print of a fact's text. "1,000" and "1000" are one number. */
function factPrint(text: string): FactPrint {
  const normal = normalised(text);
  const numbers = text.replaceAll(thousands, '').match(/\d+(?:\.\d+)?/gu) ?? [];
  return {
    normal,
    words: new Set((normal.match(/\p{L}+|\p{N}+/gu) ?? []).filter((word) => !fillers.has(word))),
    numbers: [...new Set(numbers)].toSorted().join(' '),
  };
}

/**
 * Whether two facts say the same thing: the same text in any case, spacing
 * and punctuation, or most of the same words with the same numbers. "Cut
 * costs 30%" and "Cut costs 40%" differ.
 */
function sameFact(a: FactPrint, b: FactPrint): boolean {
  if (a.normal === b.normal) {
    return a.normal !== '';
  }
  if (a.numbers !== b.numbers || a.words.size === 0 || b.words.size === 0) {
    return false;
  }
  const shared = [...a.words].filter((word) => b.words.has(word)).length;
  const jaccard = shared / (a.words.size + b.words.size - shared);
  const containment = shared / Math.min(a.words.size, b.words.size);
  return jaccard >= sharedWords.jaccard && containment >= sharedWords.containment;
}

/** A fact that says the same as an imported one: its text and the name of its project. */
export type SameFact = {
  readonly text: string;
  readonly project: string;
  /** In the bank, or earlier in the same block. */
  readonly inBank: boolean;
};

/** Each fact of the bank, of every role and project, private ones and the agent stats too, with its print. */
function bankFacts(
  tree: BankTree,
): ReadonlyArray<{ readonly fact: SameFact; readonly print: FactPrint }> {
  return projectsIn(tree).flatMap((node) =>
    node.facts.map((fact) => ({
      fact: { text: fact.text, project: node.project.name, inBank: true },
      print: factPrint(fact.text),
    })),
  );
}

/** A month after every real one: the end of a role the owner holds now. */
const open = '9999-12';

/**
 * Whether two roles' months share more than one month. An empty end runs to
 * now. A promotion that starts in the month the last title ended shares only
 * that month, so it stays a role of its own.
 */
export function overlaps(
  a: { readonly start: string; readonly end: string },
  b: { readonly start: string; readonly end: string },
): boolean {
  if (a.start === '' || b.start === '') {
    return false;
  }
  const start = a.start > b.start ? a.start : b.start;
  const endA = a.end || open;
  const endB = b.end || open;
  return start < (endA < endB ? endA : endB);
}

/** Whether the bank holds this school: the same school and degree, in any case, spacing and punctuation. */
export const sameSchool = (bank: Education, item: ImportEducation) =>
  nameForm(bank.school) === nameForm(item.school) &&
  nameForm(bank.degree) === nameForm(item.degree);

/**
 * Whether the bank holds this certification: the same name and issuer, in
 * any case and punctuation. With no issuer on either, the name alone.
 */
export function sameCertification(bank: Certification, item: ImportCertification): boolean {
  const issuers = [nameForm(bank.issuer), nameForm(item.issuer)];
  return (
    nameForm(bank.name) === nameForm(item.name) &&
    (issuers.includes('') || issuers[0] === issuers[1])
  );
}

/**
 * The names of the projects, as names compare (`nameForm`), that the block's
 * projects go beside: those of the role they go to, none under a new role,
 * or those of no employer.
 */
export function takenNames(
  tree: BankTree,
  home: Role | undefined,
  newRole: boolean,
): ReadonlySet<string> {
  if (newRole && !home) {
    return new Set();
  }
  const projects = home
    ? (tree.roles.find((node) => node.role.id === home.id)?.projects ?? [])
    : tree.outside;
  return new Set(projects.map((node) => nameForm(node.project.name)));
}

/**
 * The facts of a block, each with the fact that says the same thing in the
 * bank, or else earlier in the block, so no fact goes in twice.
 */
export function sameFacts(
  tree: BankTree,
  projects: ReadonlyArray<CheckedProject>,
): ReadonlyArray<ReadonlyArray<SameFact | undefined>> {
  const bank = bankFacts(tree);
  const earlier: Array<{ readonly fact: SameFact; readonly print: FactPrint }> = [];
  return projects.map((project) =>
    project.facts.map((item) => {
      const print = factPrint(item.value.text);
      const found = [...bank, ...earlier].find((other) => sameFact(other.print, print))?.fact;
      if (item.problems.length === 0) {
        earlier.push({
          fact: {
            text: item.value.text,
            project: project.value.name,
            inBank: false,
          },
          print,
        });
      }
      return found;
    }),
  );
}
