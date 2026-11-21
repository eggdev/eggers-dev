import { owner, profileRows, roles } from '@/lib/proposals/app-shell-data';

/**
 * The canned answers of the public chat in the public page proposal. A
 * visitor's question gets an answer from the sample bank, and only from what
 * the owner did not mark "Private". Each point of an answer is a fact as the
 * owner wrote it, so an answer never invents a number, a title or a date.
 */

export type Answer = {
  /** The first sentence of the answer. */
  readonly text: string;
  /** The facts that back the answer, as the owner wrote them. */
  readonly points: ReadonlyArray<string>;
};

/** A project that a visitor may read about: its role and its public facts. */
type PublicProject = {
  readonly id: string;
  readonly title: string;
  readonly employer: string;
  readonly facts: ReadonlyArray<string>;
};

/**
 * The bank without what the owner marked "Private": a private project goes
 * whole, and a private fact of a public project goes alone. This is the one
 * place that reads the bank for the public chat.
 */
const publicProjects: ReadonlyArray<PublicProject> = roles.flatMap((role) =>
  role.projects
    .filter((project) => !project.private)
    .map((project) => ({
      id: project.id,
      title: project.title,
      employer: role.employer,
      facts: project.facts.filter((_, index) => !project.privateFacts?.includes(index)),
    })),
);

const profile = (label: string) => profileRows.find(([name]) => name === label)?.[1] ?? '';

/** The contact details on the public page. An empty field is left out. */
export const contactDetails = {
  email: profile('Email'),
  phone: profile('Phone'),
  place: profile('Place'),
  links: profile('Links')
    .split(',')
    .map((link) => link.trim())
    .filter(Boolean),
};

export const unknownAnswer: Answer = {
  text: `I do not have that in what ${owner.first} has shared.`,
  points: contactDetails.email
    ? [`You can write to ${owner.first} at ${contactDetails.email}.`]
    : [],
};

function contactAnswer(): Answer {
  const points = [
    contactDetails.email ? `Email: ${contactDetails.email}` : '',
    contactDetails.phone ? `Phone: ${contactDetails.phone}` : '',
    contactDetails.links.length > 0 ? `Links: ${contactDetails.links.join(', ')}` : '',
  ].filter(Boolean);
  return points.length > 0
    ? { text: `${owner.first} shares these ways to get in touch.`, points }
    : unknownAnswer;
}

function placeAnswer(): Answer {
  return contactDetails.place
    ? { text: `${owner.first} is in ${contactDetails.place}.`, points: [] }
    : unknownAnswer;
}

/** Words that say nothing about the topic of a question. */
const stopWords = new Set(
  `${owner.first} ${owner.name} a an and any are about can could did do does done for from has
  have how i in is it me of on or that the their them they this to was what when where which
  who why will with work worked you your built made`
    .toLowerCase()
    .split(/\s+/u),
);

/** The topic words of a text: lower case, with a plural `s` cut off. */
function wordsOf(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/u)
      .map((word) => (word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word))
      .filter((word) => word.length > 2 && !stopWords.has(word)),
  );
}

function hits(text: string, words: ReadonlySet<string>): number {
  let count = 0;
  for (const word of wordsOf(text)) {
    if (words.has(word)) {
      count += 1;
    }
  }
  return count;
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** At most this many facts back one answer, so an answer stays short. */
const maxPoints = 3;

function projectAnswer(project: PublicProject, words: ReadonlySet<string>): Answer {
  const matching = project.facts.filter((fact) => hits(fact, words) > 0);
  const chosen = new Set(
    [...matching, ...project.facts.filter((fact) => !matching.includes(fact))].slice(0, maxPoints),
  );
  const where = project.employer === 'No employer' ? 'Outside a role' : `At ${project.employer}`;
  return {
    text: `${where}, ${owner.first} worked on ${lowerFirst(project.title)}.`,
    points: project.facts.filter((fact) => chosen.has(fact)),
  };
}

const contactWords = new Set(['contact', 'reach', 'email', 'hire', 'phone', 'touch']);
const placeWords = new Set(['live', 'based', 'location', 'located', 'remote', 'relocate']);

/** The answer to a question that a visitor writes. */
export function answerTo(question: string): Answer {
  const words = wordsOf(question);
  if ([...words].some((word) => contactWords.has(word))) {
    return contactAnswer();
  }
  if ([...words].some((word) => placeWords.has(word))) {
    return placeAnswer();
  }
  let best: PublicProject | undefined;
  let bestScore = 0;
  for (const project of publicProjects) {
    // A word in the title says more about the topic than a word in a fact.
    const score = hits(project.title, words) * 2 + hits(project.facts.join(' '), words);
    if (score > bestScore) {
      best = project;
      bestScore = score;
    }
  }
  return best ? projectAnswer(best, words) : unknownAnswer;
}

/** The questions that the page suggests, each with the answer it gives. */
export const suggestedQuestions: ReadonlyArray<string> = [
  `What has ${owner.first} done in payments?`,
  `How did ${owner.first} speed up builds?`,
  `Has ${owner.first} built apps that work offline?`,
  `How can I reach ${owner.first}?`,
];
