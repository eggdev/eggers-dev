import { readFileSync } from 'node:fs';
import path from 'node:path';

import { isCore } from '@tools/journeys/core-proof';
import { fieldOf, headerOf } from '@tools/journeys/journeys';
import type { Journey } from '@tools/journeys/journeys';

/**
 * The `Production:` line of a journey's header. A journey with one only
 * reads, and needs no development identity, so it can run on the live site.
 * `yes` runs against the dev servers too. `only` needs a deployed site, such
 * as a gate that only the host has: run by its ID, it runs against the
 * `deploy.url` of clutch.yaml. A project whose core journeys are all `n/a`
 * proves production with these.
 */
export function productionField(root: string, journey: Journey) {
  return fieldOf(headerOf(readFileSync(path.join(root, journey.file), 'utf-8')), 'Production');
}

/** The journeys that prove a deployed URL: the core journeys and each one with a `Production:` line. */
export function productionJourneys(root: string, found: ReadonlyArray<Journey>) {
  return found.filter((journey) => {
    const field = productionField(root, journey);
    return isCore(root, journey) || field === 'yes' || field === 'only';
  });
}

/** The journey that `id` names, when it says `Production: only`. */
export function deployOnly(root: string, found: ReadonlyArray<Journey>, id: string | undefined) {
  const [journey] = found;
  return found.length === 1 && journey?.id === id && productionField(root, journey) === 'only'
    ? journey
    : undefined;
}
