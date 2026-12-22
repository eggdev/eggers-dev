import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as ResumeClaims from '@repo/jobs/contract/resume-claims';

/**
 * Attributed career-envelope sources for Summary grounding: keeps each job's
 * title–employer–date pairing, each employer's technologies, and each cited
 * fact's project and employer bound together in both the verifier input and
 * the stored basis hash.
 */

/** A bank month such as 2021-03 as the words a line may use for it: "Mar 2021", "March 2021". */
export function monthWords(value: string): ReadonlyArray<string> {
  const [, year, month] = /^(\d{4})-(\d{2})$/u.exec(value) ?? [];
  const names = ResumeClaims.monthNames[Number(month) - 1];
  if (year && names) {
    return names.map((name) => `${name} ${year}`);
  }
  return value ? [value] : [];
}

/** Whether a resume keeps a role: it is in the bank and not marked `omit`. */
const keptRole = (role: Role | undefined) => role !== undefined && role.resumeRole !== 'omit';

/** One attributed source line per kept job. */
function roleSource(role: Role): string {
  const titles = [
    ...new Set([role.title, role.standardTitle ?? ''].map((v) => v.trim()).filter(Boolean)),
  ];
  const employers = [
    ...new Set([role.employer, role.legalName ?? ''].map((v) => v.trim()).filter(Boolean)),
  ];
  const start = monthWords(role.start)[0] ?? '';
  const end = role.end ? (monthWords(role.end)[0] ?? '') : 'Present';
  const dates = start || role.end ? `, ${start || 'start'} to ${end}` : '';
  return `Job: ${titles.join(' / ') || 'role'} at ${employers.join(' / ') || 'employer'}${dates}`;
}

/** One attributed source line binding a cited Summary fact to its project, role title, employer and dates. */
export function factSource(
  fact: Fact,
  project: Project | undefined,
  role: Role | undefined,
): string {
  const name = project?.name.trim() || 'project';
  if (role && !RoleKind.isSideRole(role)) {
    const title = role.title.trim() || 'role';
    const employer = role.employer.trim() || 'employer';
    const start = monthWords(role.start)[0] ?? role.start.trim();
    const when = start ? `, ${start}` : '';
    return `Fact (${name}, ${title} at ${employer}${when}): ${fact.text}`;
  }
  const kind = role ? `side project ${role.employer.trim() || name}` : 'independent project';
  return `Fact (${name}, ${kind}): ${fact.text}`;
}

/** The job and side-project career envelopes for Summary lines. */
export function careerEnvelopeOf(
  roles: ReadonlyMap<string, Role>,
  projects: ReadonlyMap<string, Project>,
  technologies: ReadonlyArray<ProjectTechnology>,
): { readonly jobCareer: ReadonlyArray<string>; readonly sideCareer: ReadonlyArray<string> } {
  const jobRoles = [...roles.values()].filter(
    (role) => keptRole(role) && !RoleKind.isSideRole(role),
  );
  const jobRoleIds = new Set(jobRoles.map((role) => role.id));
  const techByScope = (onlyJobs: boolean) => {
    const byOwner = new Map<string, Set<string>>();
    for (const chip of technologies) {
      if (chip.status !== 'confirmed') {
        continue;
      }
      const project = projects.get(chip.projectId);
      if (!project) {
        continue;
      }
      const role = roles.get(project.roleId);
      const isJob = project.roleId !== '' && jobRoleIds.has(project.roleId);
      const isSide = role !== undefined && RoleKind.isSideRole(role) && keptRole(role);
      const isOutside = project.roleId === '';
      if (onlyJobs ? !isJob : !isSide && !isOutside) {
        continue;
      }
      const label = isJob
        ? `Job technologies (${role?.employer.trim() || 'employer'})`
        : `Side project technologies (${role?.employer.trim() || project.name.trim() || 'project'})`;
      const names = byOwner.get(label) ?? new Set<string>();
      names.add(chip.name.trim());
      byOwner.set(label, names);
    }
    return [...byOwner.entries()].map(
      ([label, names]) => `${label}: ${[...names].filter(Boolean).toSorted().join(', ')}`,
    );
  };
  return {
    jobCareer: [...jobRoles.map(roleSource), ...techByScope(true)],
    sideCareer: techByScope(false),
  };
}
