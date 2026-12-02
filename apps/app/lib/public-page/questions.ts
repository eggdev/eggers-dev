import type { PublicBank } from '@repo/bank/contract/public';

/** The public projects, in the order of the studio: the jobs', the side projects', then those of no employer. */
const projectsOf = (bank: PublicBank) => [
  ...bank.roles.flatMap((role) => role.projects),
  ...(bank.sideProjects ?? []).flatMap((side) => side.projects),
  ...bank.projects,
];

/**
 * The technology that the most public projects use, by its confirmed name,
 * or undefined when none has one. A tie goes to the one the bank names
 * first, in the order of the studio.
 */
function mostUsedTechnology(bank: PublicBank): string | undefined {
  const counts = new Map<string, number>();
  for (const project of projectsOf(bank)) {
    for (const name of new Set(project.technologies)) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  let most: string | undefined;
  for (const [name, count] of counts) {
    if (count > (most === undefined ? 0 : (counts.get(most) ?? 0))) {
      most = name;
    }
  }
  return most;
}

/**
 * The questions that the public page suggests, from the public bank: the
 * first two projects, the first employer, the most used technology, and how
 * to reach the owner. A side project is never the employer. Each one names a part of the bank that a visitor may
 * see, so the public chat can answer it; the chat counts the technology from
 * public projects only. The questions use the first name of the profile.
 */
export function questionsAbout(bank: PublicBank): (first: string) => ReadonlyArray<string> {
  const projects = projectsOf(bank)
    .map((project) => project.name)
    .filter(Boolean)
    .slice(0, 2);
  const employer = bank.roles.find((role) => role.employer)?.employer;
  const technology = mostUsedTechnology(bank);
  return (first) => [
    ...projects.map((name) => `What did ${first} do on ${name}?`),
    ...(employer ? [`What did ${first} do at ${employer}?`] : []),
    ...(technology ? [`How many projects has ${first} used ${technology} on?`] : []),
    `How can I reach ${first}?`,
  ];
}
