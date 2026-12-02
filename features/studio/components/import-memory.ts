import type { StudioHref } from '@features/studio/gate';
import type { ImportRun } from '@repo/bank/contract/import-run';

/*
 * What the studio keeps of an import while the session lasts: the text that
 * the owner pasted on each import screen, so a refused item never costs the
 * owner the text, and the last Add with the IDs of its plan, so the screen
 * it opens can report it and a retry adds only what is missing. Nothing
 * here is saved on the device, and `forgetImports` drops it all when the
 * session ends. This module loads with the app, so it imports no screen.
 */

/** The last Add: where it went, its run, and where to paste again. */
export type LastImport = {
  /** The role the Add opens, or '' for the bank. */
  readonly place: string;
  readonly source: string;
  readonly run: Pick<ImportRun, 'steps' | 'sent'>;
  readonly again: StudioHref;
};

const drafts = new Map<string, string>();
let last: LastImport | undefined;
const listeners = new Set<() => void>();

function setLast(next: LastImport | undefined) {
  last = next;
  for (const listener of listeners) {
    listener();
  }
}

/** Follows the last Add, for `useSyncExternalStore`. */
export function watchLastImport(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The last Add, or undefined. */
export const lastImport = (): LastImport | undefined => last;

/** Notes an Add, or the retry of one, so the screen it opens can report it. */
export function noteImport(added: LastImport): void {
  setLast(added);
}

/** Closes the report of the last Add. */
export function clearImportReport(): void {
  setLast(undefined);
}

/** The text pasted on one import screen, by the key of its target, or ''. */
export function draftOf(key: string): string {
  return drafts.get(key) ?? '';
}

/** Keeps the text pasted on one import screen. */
export function keepDraft(key: string, text: string): void {
  drafts.set(key, text);
}

/** Drops every draft and the last report, when the session ends, so the next session never sees them. */
export function forgetImports(): void {
  drafts.clear();
  setLast(undefined);
}
