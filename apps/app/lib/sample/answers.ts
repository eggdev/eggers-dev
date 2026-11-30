import type {
  Answer,
  PublicPage,
  PublicProject,
} from '@features/public-page/components/public-page-source';

/**
 * The canned answers of the public chat in a development build. The chat
 * speaks as the owner, in the first person. An answer reads only the public
 * page that the loader returns, so it never sees a fact marked "Private".
 * Each point of an answer is a fact as the owner wrote it, so an answer never
 * invents a number, a title, a date or an employer. A production build never
 * loads this file.
 */

/** The answer to a question that the public page cannot answer. */
export function unknownAnswer(page: PublicPage): Answer {
  return {
    text: 'I have not shared that.',
    points: page.contact.email ? [`You can write to me at ${page.contact.email}.`] : [],
  };
}

function contactAnswer(page: PublicPage): Answer {
  const { email, phone, links } = page.contact;
  const points = [
    email ? `Email: ${email}` : '',
    phone ? `Phone: ${phone}` : '',
    links ? `Links: ${links.map((link) => link.url).join(', ')}` : '',
  ].filter(Boolean);
  return points.length > 0 ? { text: 'You can reach me here.', points } : unknownAnswer(page);
}

function placeAnswer(page: PublicPage): Answer {
  return page.contact.place
    ? { text: `I am in ${page.contact.place}.`, points: [] }
    : unknownAnswer(page);
}

/** Words that say nothing about the topic of a question. */
const stopWords = new Set(
  `a an and any are about can could did do does done for from has have how i in is it me
  of on or that the their them they this to was what when where which who why will with
  work worked you your built made`.split(/\s+/u),
);

/** The topic words of a text: lower case, with a plural `s` cut off. */
function wordsOf(text: string, skip: ReadonlySet<string> = stopWords): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/u)
      .map((word) => (word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word))
      .filter((word) => word.length > 2 && !skip.has(word)),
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
  const where = project.employer ? `At ${project.employer}` : 'Outside a role';
  return {
    text: `${where} I worked on ${lowerFirst(project.name)}.`,
    points: project.facts.filter((fact) => chosen.has(fact)),
  };
}

const contactWords = new Set(['contact', 'reach', 'email', 'hire', 'phone', 'touch']);
const placeWords = new Set(['live', 'based', 'location', 'located', 'remote', 'relocate']);

/** The answer to a question that a visitor writes, from the public page alone. */
export function answerTo(question: string, page: PublicPage): Answer {
  // The owner's name says nothing about the topic either.
  const skip = new Set([...stopWords, ...wordsOf(page.name)]);
  const words = wordsOf(question, skip);
  if ([...words].some((word) => contactWords.has(word))) {
    return contactAnswer(page);
  }
  if ([...words].some((word) => placeWords.has(word))) {
    return placeAnswer(page);
  }
  let best: PublicProject | undefined;
  let bestScore = 0;
  for (const project of page.projects) {
    // A word in the name or the employer says more about the topic than a word in a part or a fact.
    const score =
      hits(`${project.name} ${project.employer}`, words) * 2 +
      hits(
        [project.context, project.action, project.result, project.learning, ...project.facts].join(
          ' ',
        ),
        words,
      );
    if (score > bestScore) {
      best = project;
      bestScore = score;
    }
  }
  return best ? projectAnswer(best, words) : unknownAnswer(page);
}
