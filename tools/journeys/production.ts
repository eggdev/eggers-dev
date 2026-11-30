import { readFileSync } from 'node:fs';
import path from 'node:path';

import { isCore } from '@tools/journeys/core-proof';
import { fieldOf, headerOf } from '@tools/journeys/journeys';
import type { Journey } from '@tools/journeys/journeys';

/**
 * The `Production:` line of a journey's header. A journey that says
 * `Production: yes` proves production too: it only reads, and needs no
 * development identity, so it can run on the live site. It runs against the
 * dev servers as well. A project whose core journeys are all `n/a` proves
 * production with these.
 */
function productionField(root: string, journey: Journey) {
  return fieldOf(headerOf(readFileSync(path.join(root, journey.file), 'utf-8')), 'Production');
}

/** The journeys that prove a deployed URL: the core journeys and the `Production: yes` ones. */
export function productionJourneys(root: string, found: ReadonlyArray<Journey>) {
  return found.filter(
    (journey) => isCore(root, journey) || productionField(root, journey) === 'yes',
  );
}
