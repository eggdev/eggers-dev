import { journeys } from '@tools/journeys/journeys';
import type { Journey } from '@tools/journeys/journeys';
import { productionJourneys } from '@tools/journeys/production';
import { readRegistry } from '@tools/lint/import-policy.mjs';

/**
 * The checkout is GitHub's test merge. Its first parent must be the exact base
 * from the event. Compare the merged tree with that parent, including the
 * removed path of each rename. Missing history means a full run.
 */
export function changedFiles(root: string, base: string | undefined): Array<string> | null {
  if (!base || !/^[0-9a-f]{40}$/u.test(base)) {
    return null;
  }
  const parent = Bun.spawnSync(['git', 'rev-parse', '--verify', 'HEAD^1'], { cwd: root });
  if (parent.exitCode !== 0 || parent.stdout.toString().trim() !== base) {
    return null;
  }
  const diff = Bun.spawnSync(
    ['git', 'diff', '--no-renames', '--name-only', '-z', base, 'HEAD', '--'],
    { cwd: root },
  );
  return diff.exitCode === 0 ? diff.stdout.toString().split('\0').filter(Boolean) : null;
}

type Registry = { invariants?: Array<{ journey?: string }> };

/** The product's hard invariants include a deployed-only check. Verify the whole mapping. */
function requiredIds(root: string) {
  let registry: Registry | null;
  try {
    registry = readRegistry(root);
  } catch {
    return null;
  }
  const rules = registry?.invariants;
  if (!Array.isArray(rules) || !rules.length) {
    return null;
  }
  const ids = journeys(root)
    .filter((journey) => journey.platform === 'web')
    .map((journey) => journey.id);
  const required = rules.map((rule) => rule?.journey);
  if (new Set(ids).size !== ids.length || !required.every((id) => id && ids.includes(id))) {
    return null;
  }
  return new Set(required);
}

/**
 * Only paths isolated from the running app or the exact journey file can
 * narrow this run. No component or route is assumed to belong to one page.
 */
export function selectForCi(
  root: string,
  web: Array<Journey>,
  files: ReadonlyArray<string> | null,
) {
  const full = (why: string) => ({ selected: web, why: `${why} Running all web journeys.` });
  if (!files?.length) {
    return full('No trusted PR diff.');
  }
  const direct = new Set<Journey>();
  for (const file of files) {
    if (
      file === 'README.md' ||
      /^docs\/.*\.(?:md|png|jpe?g|svg)$/u.test(file) ||
      /^(?:tools|features|packages)\/.*\.test\.tsx?$/u.test(file)
    ) {
      continue;
    }
    const journey = web.find((item) => item.file === file);
    if (!journey) {
      return full(`Unmapped input ${JSON.stringify(file)}.`);
    }
    direct.add(journey);
  }
  const required = requiredIds(root);
  if (!required) {
    return full('Missing or ambiguous invariant mapping.');
  }
  const core = productionJourneys(root, web);
  const selected = web.filter(
    (item) => direct.has(item) || required.has(item.id) || core.includes(item),
  );
  if (!selected.length) {
    return full('No development journey matched.');
  }
  return {
    selected,
    why: `PR web journeys, including core and invariant checks (${selected.length} of ${web.length}): ${JSON.stringify(selected.map((item) => item.id))}`,
  };
}
