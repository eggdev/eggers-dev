import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { Schema } from 'effect';

/**
 * The flaky-test quarantine registry, `tools/flaky-tests.json`. The blocking
 * test runs leave each entry out, and `tools/run-quarantined.ts` runs them on
 * their own. See docs/contributing/testing.md#flaky-tests.
 */
const registryFile = 'tools/flaky-tests.json';

const flakyTest = Schema.Struct({
  file: Schema.String,
  name: Schema.String,
  issue: Schema.String,
  since: Schema.String,
  until: Schema.String,
  reason: Schema.String,
});
export type FlakyTest = typeof flakyTest.Type;

export function quarantined(root: string): FlakyTest[] {
  const file = path.join(root, registryFile);
  if (!existsSync(file)) {
    return [];
  }
  const data = Schema.decodeUnknownSync(Schema.Struct({ tests: Schema.Array(flakyTest) }))(
    JSON.parse(readFileSync(file, 'utf-8')),
  );
  return [...data.tests];
}

/** A web journey file, whose `snap` names may be quarantined too. */
const journeyFile = /(?:^|\/)journeys\/[^/]+\.pw\.ts$/u;

/**
 * A journey screenshot, quarantined by its `snap` name. `snap` in
 * `packages/journeys` reads these entries itself, because a package may not
 * import `tools/`.
 */
const isSnap = (test: FlakyTest) => journeyFile.test(test.file);

/** The quarantined `bun test` tests, which the test runs leave out. */
export const bunTests = (tests: ReadonlyArray<FlakyTest>) => tests.filter((test) => !isSnap(test));

/** `text` with each regular expression character escaped. */
const escape = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);

/**
 * A `bun test -t` pattern that matches every test except the quarantined ones.
 * Bun matches the full name, with any describe names first, so the pattern
 * allows a prefix before each quarantined name.
 */
export function excludePattern(tests: ReadonlyArray<FlakyTest>): string | null {
  if (tests.length === 0) {
    return null;
  }
  return `^(?!(?:.* )?(?:${tests.map((test) => escape(test.name)).join('|')})$)`;
}

/** The `bun test -t` pattern that matches one quarantined test. */
export const onlyPattern = (test: FlakyTest) => `^(?:.* )?${escape(test.name)}$`;
