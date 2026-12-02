import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import { projectChecks, roleChecks } from '@repo/bank/contract/coach';
import type { CoachCheck } from '@repo/bank/contract/coach';
import type {
  Checked,
  CheckedProject,
  ImportBlock,
  ImportCertification,
  ImportEducation,
  ImportFact,
  ImportRole,
  ImportTechnology,
} from '@repo/bank/contract/import';
import { roleKindOf } from '@repo/bank/contract/role-kind';
import type { BankTree } from '@repo/bank/contract/tree';

/*
 * The plan of an import: what a read block adds to the bank as it is now,
 * and the ticks of the preview. `import-steps.ts` holds the commands of an
 * Add. The studio's import screen shows the preview and runs the commands
 * as the owner, the same commands that the forms run, so the server checks
 * each one again.
 */

/** Where the owner pasted the block: the bank, or the screen of one role. */
export type ImportTarget =
  | { readonly kind: 'bank' }
  | { readonly kind: 'role'; readonly role: Role };

/** One item of the preview: its key for the ticks, and the item as read. */
export type PreviewItem<T> = { readonly key: string } & Checked<T>;

export type ProjectPreview = PreviewItem<CheckedProject['value']> & {
  /** The writing coach's checks, as hints. They keep nothing out. */
  readonly hints: ReadonlyArray<CoachCheck>;
  /** A project of the same name is in the role already, so it starts unticked. */
  readonly exists: boolean;
  /** Why the project cannot go in while its role has a problem, or undefined. */
  readonly blocked: string | undefined;
  readonly technologies: ReadonlyArray<PreviewItem<ImportTechnology>>;
  readonly facts: ReadonlyArray<PreviewItem<ImportFact>>;
};

export type RolePreview = PreviewItem<ImportRole> & {
  readonly hints: ReadonlyArray<CoachCheck>;
  /** The role in the bank of the same kind, with the same employer and start. The projects go there, and it stays as it is. */
  readonly match: Role | undefined;
  /** The roles in the bank that match, when there is more than one: no role is picked. */
  readonly ambiguous: ReadonlyArray<Role>;
};

export type ImportPreview = {
  readonly source: string;
  /** The role of the block, on the bank. Null with no role, or on a role's screen. */
  readonly role: RolePreview | null;
  /** The role in the bank that the projects go to, or undefined for a new role or for no employer. */
  readonly home: Role | undefined;
  /** What the studio leaves out of the block on this screen, as sentences. */
  readonly ignored: ReadonlyArray<string>;
  readonly projects: ReadonlyArray<ProjectPreview>;
  readonly education: ReadonlyArray<PreviewItem<ImportEducation>>;
  readonly certifications: ReadonlyArray<PreviewItem<ImportCertification>>;
};

/** The key of the role in the ticks. */
export const roleKey = 'role';

/** A name as two names compare: in lower case, with no space. */
const compareForm = (text: string) => text.toLowerCase().replaceAll(/\s+/gu, '');

/**
 * The roles in the bank of this kind, with this employer, in any case and
 * spacing, and this start. A side project never matches a job of the same
 * name, nor a job a side project.
 */
export function matchingRoles(tree: BankTree, role: ImportRole): ReadonlyArray<Role> {
  const employer = compareForm(role.employer);
  return tree.roles
    .filter(
      (node) =>
        roleKindOf(node.role) === role.kind &&
        compareForm(node.role.employer) === employer &&
        node.role.start === role.start,
    )
    .map((node) => node.role);
}

/** Why the projects wait while the block's role has a problem. */
export const fixRoleFirst = 'Fix the role first. Its projects would lose their role.';

/** Why the projects wait while two roles in the bank match the block's role. */
export const pickARole =
  'More than one role in your bank has this employer and start. Import from the screen of the role you mean.';

/** The role of a block as a record, for the writing coach. */
function roleRecordOf(role: ImportRole): Role {
  return { id: roleKey, ...role, createdAt: '', updatedAt: '' };
}

/** A project of a block and its facts as records, for the writing coach. */
function projectHints(key: string, project: CheckedProject): ReadonlyArray<CoachCheck> {
  const record: Project = {
    id: key,
    roleId: '',
    ...project.value,
    active: false,
    createdAt: '',
    updatedAt: '',
  };
  const facts: Array<Fact> = project.facts.map((fact, index) => ({
    id: `${key}.f${index}`,
    projectId: key,
    text: fact.value.text,
    private: fact.value.private,
    createdAt: '',
    updatedAt: '',
  }));
  return projectChecks(record, facts);
}

/**
 * The names of the projects, in lower case, that the block's projects go
 * beside: those of the role they go to, none under a new role, or those of
 * no employer.
 */
function takenNames(tree: BankTree, home: Role | undefined, newRole: boolean): ReadonlySet<string> {
  if (newRole && !home) {
    return new Set();
  }
  const projects = home
    ? (tree.roles.find((node) => node.role.id === home.id)?.projects ?? [])
    : tree.outside;
  return new Set(projects.map((node) => node.project.name.trim().toLowerCase()));
}

/**
 * The preview of a block on a screen. On the bank, a role with the employer
 * and the start of a role in the bank matches it: its projects go to that
 * role, which stays as it is. A role with a problem blocks its projects,
 * which would lose their role. On a role's screen, the projects go to that
 * role, and the block's role, schools and certifications stay out. A project
 * whose name is in its role already is flagged.
 */
export function previewImport(
  block: ImportBlock,
  tree: BankTree,
  target: ImportTarget,
): ImportPreview {
  const onRole = target.kind === 'role';
  const role = onRole || !block.role ? null : block.role;
  const matches = role && role.problems.length === 0 ? matchingRoles(tree, role.value) : [];
  const match = matches.length === 1 ? matches[0] : undefined;
  const ambiguous = matches.length > 1 ? matches : [];
  const home = onRole ? target.role : match;
  const blocked = role && role.problems.length > 0 ? fixRoleFirst : undefined;
  const existing = takenNames(tree, home, role !== null);
  const ignored = onRole
    ? [
        ...(block.role
          ? ['The role in this block is left out. Its projects go to this role.']
          : []),
        ...(block.education.length + block.certifications.length > 0
          ? ['Schools and certifications are left out here. Import them from the knowledge bank.']
          : []),
      ]
    : [];
  return {
    source: block.source,
    role: role
      ? {
          key: roleKey,
          ...role,
          hints: roleChecks(roleRecordOf(role.value)),
          match,
          ambiguous,
        }
      : null,
    home,
    ignored,
    projects: block.projects.map((project, index) => {
      const key = `p${index}`;
      return {
        key,
        value: project.value,
        problems: project.problems,
        hints: projectHints(key, project),
        exists: existing.has(project.value.name.trim().toLowerCase()),
        blocked: blocked ?? (ambiguous.length > 0 ? pickARole : undefined),
        technologies: project.technologies.map((item, at) => ({
          key: `${key}.t${at}`,
          ...item,
        })),
        facts: project.facts.map((item, at) => ({
          key: `${key}.f${at}`,
          ...item,
        })),
      };
    }),
    education: onRole ? [] : block.education.map((item, index) => ({ key: `e${index}`, ...item })),
    certifications: onRole
      ? []
      : block.certifications.map((item, index) => ({
          key: `c${index}`,
          ...item,
        })),
  };
}

export type Ticks = ReadonlySet<string>;

const fine = (item: Checked<unknown>) => item.problems.length === 0;

/** Whether the role of the block goes in as a new role: there is one, and it matched no role. */
export const addsRole = (preview: ImportPreview) =>
  preview.role !== null && preview.role.match === undefined && preview.role.ambiguous.length === 0;

/** The ticks of a project's parts by default: each technology and each fact for the bank. */
function projectDefaults(project: ProjectPreview): Array<string> {
  return [
    ...project.technologies.filter(fine).map((item) => item.key),
    ...project.facts
      .filter((item) => fine(item) && item.value.tier === 'bank')
      .map((item) => item.key),
  ];
}

/** Whether a project may be ticked by itself: no problem and an open role. */
const projectOpen = (project: ProjectPreview) => fine(project) && project.blocked === undefined;

/**
 * The ticks that a preview starts with: each item with no problem, except a
 * project whose name is in its role already, and a fact that waits on its
 * question.
 */
export function defaultTicks(preview: ImportPreview): Ticks {
  const role = addsRole(preview) && preview.role && fine(preview.role) ? [roleKey] : [];
  const projects = preview.projects.flatMap((project) =>
    projectOpen(project) && !project.exists ? [project.key, ...projectDefaults(project)] : [],
  );
  return new Set([
    ...role,
    ...projects,
    ...preview.education.filter(fine).map((item) => item.key),
    ...preview.certifications.filter(fine).map((item) => item.key),
  ]);
}

/** The project of a technology's or a fact's key, such as `p2` of `p2.f0`. */
const projectKeyOf = (key: string) => key.split('.')[0] ?? key;

/** The item of a key, with its project when it is a part of one. */
function itemOf(
  preview: ImportPreview,
  key: string,
): { readonly item: Checked<unknown>; readonly project?: ProjectPreview } | undefined {
  if (key === roleKey) {
    return preview.role ? { item: preview.role } : undefined;
  }
  const project = preview.projects.find((candidate) => candidate.key === projectKeyOf(key));
  if (project) {
    const part = [...project.technologies, ...project.facts].find(
      (candidate) => candidate.key === key,
    );
    if (key === project.key) {
      return { item: project, project };
    }
    return part ? { item: part, project } : undefined;
  }
  const item = [...preview.education, ...preview.certifications].find(
    (candidate) => candidate.key === key,
  );
  return item ? { item } : undefined;
}

/**
 * Whether the owner may tick an item now. An item with a problem never. A
 * matched role is not an item. A project needs its role ticked when the
 * role is new, and a part of a project needs its project ticked.
 */
export function canTick(preview: ImportPreview, ticks: Ticks, key: string): boolean {
  const found = itemOf(preview, key);
  if (!found || !fine(found.item)) {
    return false;
  }
  if (key === roleKey) {
    return addsRole(preview);
  }
  const { project } = found;
  if (!project) {
    return true;
  }
  if (key === project.key) {
    return projectOpen(project) && (!addsRole(preview) || ticks.has(roleKey));
  }
  return ticks.has(project.key);
}

/**
 * The ticks after the owner ticks or unticks one item. Unticking a project
 * unticks its parts, and ticking it again ticks their defaults. The same
 * holds for a new role and its projects. An item that may not be ticked
 * stays as it was.
 */
export function setTick(preview: ImportPreview, ticks: Ticks, key: string, on: boolean): Ticks {
  if (on && !canTick(preview, ticks, key)) {
    return ticks;
  }
  const next = new Set(ticks);
  const projects =
    key === roleKey ? preview.projects : preview.projects.filter((project) => project.key === key);
  if (on) {
    next.add(key);
    for (const project of projects) {
      if (key === project.key || (projectOpen(project) && !project.exists)) {
        next.add(project.key);
        for (const part of projectDefaults(project)) {
          next.add(part);
        }
      }
    }
    return next;
  }
  next.delete(key);
  for (const project of projects) {
    next.delete(project.key);
    for (const part of [...project.technologies, ...project.facts]) {
      next.delete(part.key);
    }
  }
  return next;
}

/**
 * Whether a preview that the bank built again says something else about
 * where the items go: another role, another match, another doubt about the
 * match, or another project of the same name. The screen then shows the new
 * preview and asks for Add again.
 */
export function previewChanged(before: ImportPreview, after: ImportPreview): boolean {
  const placeOf = (preview: ImportPreview) =>
    [
      preview.home?.id ?? '',
      preview.role?.match?.id ?? '',
      (preview.role?.ambiguous ?? []).map((role) => role.id).join(','),
      ...preview.projects.map((project) => `${project.exists}:${project.blocked ?? ''}`),
    ].join('|');
  return placeOf(before) !== placeOf(after);
}
