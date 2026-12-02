import { useStudioRouter } from '@features/studio/components/studio-router';
import type { StudioHref } from '@features/studio/gate';
import { factRecord, projectRecord, roleRecord, technologyRecord } from '@repo/bank/contract/bank';
import { certificationRecord, educationRecord } from '@repo/bank/contract/credentials';
import { countsLabel } from '@repo/bank/contract/import-steps';
import type { ImportKind, ImportStep } from '@repo/bank/contract/import-steps';
import { Button } from '@repo/design-system/ui/button';
import { cn } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import { useRecords } from '@repo/sync/ui/sync-provider';
import { useSyncExternalStore } from 'react';
import { View } from 'react-native';

/*
 * What the studio keeps of an import while it stays open: the text that the
 * owner pasted on each import screen, so a refused item never costs the
 * owner the text, and the last Add, so the screen it opens can say what went
 * in. Nothing here is saved on the device.
 */

/** The last Add: where it went, the steps it ran, and where to paste again. */
type LastImport = {
  /** The role the Add opens, or '' for the bank. */
  readonly place: string;
  readonly source: string;
  readonly steps: ReadonlyArray<ImportStep>;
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

function watchLast(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const readLast = () => last;

/** Closes the report of the last Add. */
const clearReport = () => setLast(undefined);

/** The text pasted on one import screen, by the key of its target, or ''. */
export function draftOf(key: string): string {
  return drafts.get(key) ?? '';
}

/** Keeps the text pasted on one import screen. */
export function keepDraft(key: string, text: string): void {
  drafts.set(key, text);
}

/** Notes an Add, so the screen it opens can report it. */
export function noteImport(added: LastImport): void {
  setLast(added);
}

const itemNames: Record<ImportKind, string> = {
  role: 'Role',
  project: 'Project',
  fact: 'Fact',
  technology: 'Technology',
  education: 'School',
  certification: 'Certification',
};

const ids = (rows: ReadonlyArray<{ readonly id: string }>) => new Set(rows.map((row) => row.id));

/** The IDs of the records that each kind of step adds, as the pool holds them now. */
function useHeld(): ReadonlyMap<ImportKind, ReadonlySet<string>> {
  const technologies = useRecords(technologyRecord).filter((row) => row.status === 'confirmed');
  return new Map<ImportKind, ReadonlySet<string>>([
    ['role', ids(useRecords(roleRecord))],
    ['project', ids(useRecords(projectRecord))],
    ['fact', ids(useRecords(factRecord))],
    ['technology', ids(technologies)],
    ['education', ids(useRecords(educationRecord))],
    ['certification', ids(useRecords(certificationRecord))],
  ]);
}

/**
 * The report of the last Add on the screen it opened: how many of each kind
 * went in, as the bank holds them now. A record that the server refuses
 * leaves the bank, so the report follows: it then lists each item that is
 * not in, and links back to the import, where the pasted text waits.
 * `place` is the role of the screen, or '' on the bank.
 */
export function ImportReport({
  place,
  className,
}: {
  readonly place: string;
  readonly className?: string;
}) {
  const { Link } = useStudioRouter();
  const held = useHeld();
  const shown = useSyncExternalStore(watchLast, readLast, readLast);
  if (!shown || shown.place !== place) {
    return null;
  }
  const isHeld = (step: ImportStep) => held.get(step.kind)?.has(step.id) ?? false;
  const added = shown.steps.filter(isHeld);
  const missing = shown.steps.filter((step) => !isHeld(step));
  return (
    <View
      role="status"
      aria-live="polite"
      className={cn('gap-3 rounded-surface border border-line bg-surface p-4', className)}
    >
      <View className="gap-1">
        <Text variant="label" role="heading" aria-level={2} className="font-semibold">
          {shown.source.trim() ? `Imported from ${shown.source.trim()}` : 'Import done'}
        </Text>
        <Text variant="caption" tone="muted" className="text-pretty tabular-nums">
          {added.length > 0 ? `Added ${countsLabel(added)}.` : 'Nothing was added.'}
        </Text>
      </View>
      {missing.length > 0 ? (
        <View className="gap-2">
          <Text variant="caption" tone="danger" className="text-pretty tabular-nums">
            {`Not added: ${countsLabel(missing)}. Your pasted text is kept in Import.`}
          </Text>
          <View role="list" aria-label="Not added" className="gap-1">
            {missing.map((step) => (
              <Text key={step.key} role="listitem" variant="caption" className="text-pretty">
                {`${itemNames[step.kind]}: ${step.label}`}
              </Text>
            ))}
          </View>
        </View>
      ) : null}
      <View className="flex-row flex-wrap gap-2">
        {missing.length > 0 ? (
          <Link href={shown.again}>
            <Button size="small">Back to the import</Button>
          </Link>
        ) : null}
        <Button size="small" onPress={clearReport}>
          Done
        </Button>
      </View>
    </View>
  );
}
