import type { PublicBank } from '@repo/bank/contract/public';

/**
 * The questions that the public page suggests, from the public bank: the
 * first two projects, the first employer, and how to reach the owner. Each
 * one names a part of the bank that a visitor may see, so the public chat
 * can answer it. The questions use the first name of the profile.
 */
export function questionsAbout(bank: PublicBank): (first: string) => ReadonlyArray<string> {
  const projects = [...bank.roles.flatMap((role) => role.projects), ...bank.projects]
    .map((project) => project.name)
    .filter(Boolean)
    .slice(0, 2);
  const employer = bank.roles.find((role) => role.employer)?.employer;
  return (first) => [
    ...projects.map((name) => `What did ${first} do on ${name}?`),
    ...(employer ? [`What did ${first} do at ${employer}?`] : []),
    `How can I reach ${first}?`,
  ];
}
