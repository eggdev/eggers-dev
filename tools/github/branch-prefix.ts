/** The prefix when clutch.yaml names neither `pr.branchPrefix` nor a project. */
export const defaultBranchPrefix = 'clutch/cl-';

/** The value at `key` of an object, or undefined. */
function child(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null ? Reflect.get(value, key) : undefined;
}

/** The text at `key` of an object, or undefined when it is missing, empty or not text. */
function text(value: unknown, key: string) {
  const at = child(value, key);
  return typeof at === 'string' && at !== '' ? at : undefined;
}

/** A project name as a branch segment: lower case, with each run of other characters as one `-`. */
function projectSlug(project: string | undefined) {
  const slug = (project ?? '')
    .toLowerCase()
    .replaceAll(/[^a-z0-9._-]+/gu, '-')
    .replaceAll(/^-+|-+$/gu, '');
  return slug || undefined;
}

/**
 * The prefix that parsed clutch.yaml sets, where any key may be missing or of
 * the wrong type: `pr.branchPrefix`, else `<project>/<ticket prefix>-` from
 * the sanitized project name and the ticket prefix in lower case, or `cl`, the
 * letters of each issue id, with no ticket prefix. Undefined with no project.
 */
export function configuredBranchPrefix(config: unknown) {
  const explicit = text(child(config, 'pr'), 'branchPrefix');
  if (explicit) {
    return explicit;
  }
  const project = projectSlug(text(config, 'project'));
  const ticket = text(child(config, 'tickets'), 'prefix') ?? 'cl';
  return project ? `${project}/${ticket.toLowerCase()}-` : undefined;
}

/** The prefix of an agent's branch: the configured one, else `clutch/cl-`. */
export const branchPrefixOf = (config: unknown) =>
  configuredBranchPrefix(config) ?? defaultBranchPrefix;
