import * as ImportItems from '@repo/bank/contract/import-items';
import type { ImportTier } from '@repo/bank/contract/import-items';
import * as ImportReader from '@repo/bank/contract/import-reader';
import type { RoleKind } from '@repo/bank/contract/role-kind';

/*
 * The bank-import block: what an agent writes after it mines an old
 * repository, and the owner pastes into the studio. This module reads the
 * block and checks each item with the bank's own rules, before anything is
 * written. Nothing here rewords a text: an item goes in as written, or it
 * shows its problem and stays out. `import-plan.ts` turns a read block into
 * the preview and the commands.
 *
 * The block, version 1:
 *
 *     { "version": 1, "source": "", "role": { ... } | null,
 *       "projects": [{ ..., "technologies": [""], "facts": [{ ... }] }],
 *       "education": [{ ... }], "certifications": [{ ... }] }
 *
 * docs/contributing/architecture/owner-imports-work.md holds every field.
 */

/** The one version of the block that the studio reads. */
export const importVersion = 1;

export type ImportRole = {
  /** A `job` at an employer, or a `side` project of the owner's own. A missing one is a job. */
  readonly kind: RoleKind;
  readonly employer: string;
  readonly legalName: string;
  /** The employer's `https://` origin, or a side project's whole link, as `roleWebsiteOf` stores it, or ''. */
  readonly website: string;
  readonly title: string;
  readonly standardTitle: string;
  readonly location: string;
  readonly start: string;
  readonly end: string;
  readonly private: boolean;
};

export type ImportFact = {
  readonly text: string;
  readonly private: boolean;
  readonly tier: ImportTier;
  readonly question: string;
};

/** A technology as the bank stores it: the catalog name and key, or the typed name and its key. */
export type ImportTechnology = { readonly name: string; readonly key: string };

export type ImportProject = {
  readonly name: string;
  readonly context: string;
  readonly action: string;
  readonly result: string;
  readonly learning: string;
  readonly teamSize: string;
  readonly partners: string;
  readonly reach: string;
  readonly private: boolean;
};

export type ImportEducation = {
  readonly school: string;
  readonly degree: string;
  readonly field: string;
  readonly start: string;
  readonly end: string;
  readonly honors: string;
  readonly private: boolean;
};

export type ImportCertification = {
  readonly name: string;
  readonly issuer: string;
  readonly year: string;
  readonly expires: string;
  /** The whole link, as `linkOf` stores it, or ''. */
  readonly link: string;
  readonly private: boolean;
};

/** One item of a block, and the problems that keep it out. No problem means it may go in. */
export type Checked<T> = {
  readonly value: T;
  readonly problems: ReadonlyArray<string>;
};

export type CheckedProject = Checked<ImportProject> & {
  readonly technologies: ReadonlyArray<Checked<ImportTechnology>>;
  readonly facts: ReadonlyArray<Checked<ImportFact>>;
};

/** A block that the studio could read, each item with its problems. */
export type ImportBlock = {
  readonly source: string;
  readonly role: Checked<ImportRole> | null;
  readonly projects: ReadonlyArray<CheckedProject>;
  readonly education: ReadonlyArray<Checked<ImportEducation>>;
  readonly certifications: ReadonlyArray<Checked<ImportCertification>>;
};

export type ImportRead =
  | { readonly ok: true; readonly block: ImportBlock }
  | { readonly ok: false; readonly problem: string };

/** Whether a text parses as JSON. */
function parses(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    // Invalid JSON is a negative result for this format probe.
    return false;
  }
}

/** A line that opens or closes a fence: three backticks and an optional language, alone on it. */
const delimiter = /^[ \t]*```[ \t]*([\w+-]*)[ \t]*$/u;

/**
 * Each fenced block of a text, with its language. A fence opens and closes
 * only on a line of its own, so three backticks inside a sentence of the
 * block never end it.
 */
export function fencesOf(
  text: string,
): ReadonlyArray<{ readonly language: string; readonly body: string }> {
  const lines = text.split(/\r?\n/u);
  const fences: { language: string; body: string }[] = [];
  let open: { readonly language: string; readonly from: number } | undefined;
  for (const [index, line] of lines.entries()) {
    const match = delimiter.exec(line);
    if (!match) {
      continue;
    }
    const language = match[1] ?? '';
    if (!open) {
      open = { language, from: index + 1 };
    } else if (language === '') {
      fences.push({ language: open.language, body: lines.slice(open.from, index).join('\n') });
      open = undefined;
    }
  }
  return fences;
}

/**
 * The JSON of a pasted text: the whole text when it parses as JSON, else
 * the body of its first ```bank-import fence, else of its first ```json or
 * bare fence, else the whole text.
 */
export function jsonOf(text: string): string {
  const bare = text.trim();
  if (parses(bare)) {
    return bare;
  }
  const fences = fencesOf(text);
  const fence =
    fences.find((candidate) => candidate.language === 'bank-import') ??
    fences.find((candidate) => candidate.language === 'json' || candidate.language === '');
  return (fence?.body ?? bare).trim();
}

/** The sentence of a block of another version, or of none. */
function versionProblem(version: unknown): string | undefined {
  if (version === importVersion) {
    return undefined;
  }
  return version === undefined
    ? 'This block has no version. The studio reads blocks with "version": 1.'
    : `This block is version ${JSON.stringify(version)}. The studio reads version 1 only, so ask the mining agent for a version 1 block.`;
}

/**
 * Reads a pasted bank-import block, bare or in its fence, and checks each
 * item. A text that is not a block of version 1 gives one plain problem. A
 * block gives each item with its own problems, so one bad item keeps out
 * only itself. Unknown keys are ignored.
 */
export function readImport(text: string): ImportRead {
  const json = jsonOf(text);
  if (json === '') {
    return { ok: false, problem: 'Paste a bank-import block first.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    const detail = error instanceof Error ? ` ${error.message}.` : '';
    return {
      ok: false,
      problem: `This is not valid JSON.${detail} Paste the whole block, from the first { to the last }.`,
    };
  }
  if (!ImportReader.isFields(parsed)) {
    return {
      ok: false,
      problem: 'This is not a bank-import block. A block is one object in { }.',
    };
  }
  const version = versionProblem(parsed['version']);
  if (version) {
    return { ok: false, problem: version };
  }
  const read = ImportReader.reader(parsed);
  const source = read.text('source');
  const role =
    parsed['role'] === undefined || parsed['role'] === null
      ? null
      : ImportItems.checkRole(parsed['role']);
  const block = {
    source,
    role,
    projects: read.list('projects').map(ImportItems.checkProject),
    education: read.list('education').map(ImportItems.checkEducation),
    certifications: read.list('certifications').map(ImportItems.checkCertification),
  };
  const [problem] = read.problems;
  if (problem) {
    return { ok: false, problem };
  }
  const empty =
    !role &&
    block.projects.length === 0 &&
    block.education.length === 0 &&
    block.certifications.length === 0;
  return empty
    ? {
        ok: false,
        problem: 'This block holds nothing to add: no role, project, school or certification.',
      }
    : { ok: true, block };
}
