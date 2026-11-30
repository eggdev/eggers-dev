import type { Project, Role } from '@repo/bank/contract/bank';
import { projectsIn } from '@repo/bank/contract/tree';
import type { BankTree } from '@repo/bank/contract/tree';
import { resumeParts } from '@repo/jobs/contract/resume';
import type { Resume } from '@repo/jobs/contract/resume';
import { groundedLine } from '@repo/jobs/contract/resume-grounding';
import type { Profile } from '@repo/profile/contract/profile';

type Line = Resume['lines'][number];

/** One line of the resume, with its index in the record, which an edit names. */
export type ResumeEntry = { readonly index: number; readonly line: Line };
/** The lines of one project, in part order: Context, Action, Result, Learning. */
type ResumeProject = {
  readonly project: Project;
  readonly entries: ReadonlyArray<ResumeEntry>;
};
/** The projects of one role, or of no employer when `role` is null. */
export type ResumeRole = {
  readonly role: Role | null;
  readonly projects: ReadonlyArray<ResumeProject>;
};

/** The text of each fact of the bank by its ID. */
export function factTextsOf(tree: BankTree): ReadonlyMap<string, string> {
  return new Map(
    projectsIn(tree).flatMap((node) => node.facts.map((fact) => [fact.id, fact.text] as const)),
  );
}

/**
 * The lines that the current bank still supports, under the role and the
 * project of the first fact each line cites, in the order of the bank. Every
 * title, employer and date comes from the bank, never from the model.
 */
export function resumeSections(
  lines: ReadonlyArray<Line>,
  tree: BankTree,
): ReadonlyArray<ResumeRole> {
  const facts = factTextsOf(tree);
  const projectOf = new Map(
    projectsIn(tree).flatMap((node) => node.facts.map((fact) => [fact.id, node.project.id])),
  );
  const entriesOf = new Map<string, Array<ResumeEntry>>();
  for (const [index, line] of lines.entries()) {
    const project = projectOf.get(line.factIds[0] ?? '');
    if (project !== undefined && groundedLine(line, facts)) {
      entriesOf.set(project, [...(entriesOf.get(project) ?? []), { index, line }]);
    }
  }
  const inPartOrder = (entries: ReadonlyArray<ResumeEntry>) =>
    entries.toSorted((a, b) => resumeParts.indexOf(a.line.part) - resumeParts.indexOf(b.line.part));
  const sections = [
    ...tree.roles.map((node) => ({ role: node.role, projects: node.projects })),
    { role: null, projects: tree.outside },
  ];
  return sections
    .map(({ role, projects }) => ({
      role,
      projects: projects.flatMap((node) => {
        const entries = entriesOf.get(node.project.id);
        return entries ? [{ project: node.project, entries: inPartOrder(entries) }] : [];
      }),
    }))
    .filter((section) => section.projects.length > 0);
}

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A bank month such as 2021-03 as "Mar 2021". Any other text stays as it is. */
function monthLabel(value: string): string {
  const [, year, month] = /^(\d{4})-(\d{2})$/u.exec(value) ?? [];
  const name = months[Number(month) - 1];
  return year && name ? `${name} ${year}` : value;
}

/** A role's heading: its title and employer, then its dates, all from the bank. */
export function roleHeading(role: Role | null): { readonly title: string; readonly dates: string } {
  if (!role) {
    return { title: 'Other projects', dates: '' };
  }
  const title = [role.title.trim(), role.employer.trim()].filter(Boolean).join(', ');
  const dates = role.start
    ? `${monthLabel(role.start)} – ${role.end ? monthLabel(role.end) : 'present'}`
    : '';
  return { title: title || 'Untitled role', dates };
}

/** The resume header from the profile: the name, then the contact details on one line. The model never writes them. */
export function headerOf(profile: Profile | undefined): {
  readonly name: string;
  readonly contact: string;
} {
  const contact = [
    profile?.email,
    profile?.phone,
    profile?.place,
    ...(profile?.links.map((link) => link.url) ?? []),
  ]
    .map((value) => value?.trim())
    .filter(Boolean)
    .join(' · ');
  return { name: profile?.name.trim() ?? '', contact };
}

/** The plain text that Copy and Share export: the header, then each role, project and line. */
export function resumeText(profile: Profile | undefined, sections: ReadonlyArray<ResumeRole>) {
  const { name, contact } = headerOf(profile);
  const blocks = [[name, contact].filter(Boolean).join('\n')];
  for (const { role, projects } of sections) {
    const { title, dates } = roleHeading(role);
    blocks.push(
      [
        [title, dates].filter(Boolean).join(' · '),
        ...projects.flatMap(({ project, entries }) => [
          '',
          project.name.trim() || 'Untitled project',
          ...entries.map(({ line }) => `• ${line.text}`),
        ]),
      ].join('\n'),
    );
  }
  return blocks.filter(Boolean).join('\n\n');
}

/**
 * Opens the resume as a printable page, so the browser offers Save as PDF.
 * Each text goes in through `textContent`, so bank text never becomes HTML.
 */
export function printResume(profile: Profile | undefined, sections: ReadonlyArray<ResumeRole>) {
  const popup = window.open('', '_blank');
  if (!popup) {
    return false;
  }
  const page = popup.document;
  const add = (parent: HTMLElement, tag: string, text = '') => {
    const element = page.createElement(tag);
    element.textContent = text;
    parent.append(element);
    return element;
  };
  const { name, contact } = headerOf(profile);
  page.title = name ? `${name} – Resume` : 'Resume';
  const style = add(page.head, 'style');
  style.textContent =
    'body{font:11pt/1.45 Georgia,serif;margin:2rem auto;max-width:42rem;color:#111}h1{font-size:20pt;margin:0}h2{font-size:13pt;margin:1.4rem 0 0}h3{font-size:11pt;margin:.8rem 0 .2rem}p{margin:.2rem 0}ul{margin:.2rem 0;padding-left:1.2rem}.muted{color:#555}';
  if (name) {
    add(page.body, 'h1', name);
  }
  if (contact) {
    add(page.body, 'p', contact).className = 'muted';
  }
  for (const { role, projects } of sections) {
    const { title, dates } = roleHeading(role);
    add(page.body, 'h2', title);
    if (dates) {
      add(page.body, 'p', dates).className = 'muted';
    }
    for (const { project, entries } of projects) {
      add(page.body, 'h3', project.name.trim() || 'Untitled project');
      const list = add(page.body, 'ul');
      for (const { line } of entries) {
        add(list, 'li', line.text);
      }
    }
  }
  popup.addEventListener('afterprint', () => popup.close(), { once: true });
  popup.print();
  return true;
}
