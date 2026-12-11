import {
  clearImportReport,
  lastImport,
  noteImport,
  watchLastImport,
} from '@features/studio/components/import-memory';
import type { LastImport } from '@features/studio/components/import-memory';
import { useHeldOf, useImportWriters } from '@features/studio/components/import-writers';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { retryImport, stepStates } from '@repo/bank/contract/import-run';
import { countsLabel } from '@repo/bank/contract/import-steps';
import type { ImportKind, ImportStep } from '@repo/bank/contract/import-steps';
import { Button } from '@repo/design-system/ui/button';
import { cn } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import { usePendingOf } from '@repo/sync/ui/sync-provider';
import { useSyncExternalStore } from 'react';
import { View } from 'react-native';

const itemNames: Record<ImportKind, string> = {
  role: 'Role',
  project: 'Project',
  fact: 'Fact',
  technology: 'Technology',
  education: 'School',
  certification: 'Certification',
};

/** Whether a screen shows the report: the role it opened, or the bank when that role is not there. */
function shownHere(
  shown: LastImport,
  place: string,
  roleIds: ReadonlyArray<string> | undefined,
): boolean {
  return shown.place === place || (roleIds !== undefined && !roleIds.includes(shown.place));
}

/**
 * The report of the last Add on the screen it opened: what is in the bank,
 * what is still on its way to the server, and what is not in the bank. It
 * follows the bank and the server's answers, so an item that the server
 * refuses moves to "Not added". "Try again" runs only the missing items,
 * with the same IDs and parents, and "Back to the import" opens the pasted
 * text. `place` is the role of the screen, or '' on the bank. On the bank,
 * `roleIds` names the roles there, so the report of an Add whose role is
 * gone shows on the bank.
 */
export function ImportReport({
  place,
  roleIds,
  className,
}: {
  readonly place: string;
  readonly roleIds?: ReadonlyArray<string>;
  readonly className?: string;
}) {
  const { Link } = useStudioRouter();
  const shown = useSyncExternalStore(watchLastImport, lastImport, lastImport);
  const heldOf = useHeldOf();
  const write = useImportWriters();
  const pending = usePendingOf(shown ? [...shown.run.sent.values()].flat() : []);
  if (!shown || !shownHere(shown, place, roleIds)) {
    return null;
  }
  const states = stepStates(shown.run, heldOf, pending);
  const inState = (state: string) =>
    shown.run.steps.filter((step: ImportStep) => states.get(step.key) === state);
  const added = inState('added');
  const sending = inState('sending');
  const missing = inState('missing');
  // Reserve space from the whole import. While the server answers, Added and Sending
  // can both be visible, and a long list of kinds can wrap on a phone.
  const kinds = new Set(shown.run.steps.map((step) => step.kind));
  const retry = () => noteImport({ ...shown, run: retryImport(shown.run, write, heldOf) });
  return (
    <View
      role="status"
      aria-live="polite"
      className={cn('gap-3 rounded-surface border border-line bg-surface p-4', className)}
    >
      <View className="gap-1">
        <Text variant="label" role="heading" aria-level={2} className="font-semibold">
          {shown.source.trim() ? `Imported from ${shown.source.trim()}` : 'Import'}
        </Text>
        {added.length > 0 || sending.length > 0 ? (
          <View
            className={cn(
              'gap-1',
              shown.run.steps.length > 1 && 'min-h-10',
              kinds.size > 3 && 'min-h-15 desktop:min-h-10',
            )}
          >
            {added.length > 0 ? (
              <Text variant="caption" tone="muted" className="text-pretty tabular-nums">
                {`Added ${countsLabel(added)}.`}
              </Text>
            ) : null}
            {sending.length > 0 ? (
              <Text variant="caption" tone="muted" className="text-pretty tabular-nums">
                {`Sending ${countsLabel(sending)}…`}
              </Text>
            ) : null}
          </View>
        ) : null}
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
          <Button size="small" disabled={sending.length > 0} onPress={retry}>
            Try again
          </Button>
        ) : null}
        {missing.length > 0 ? (
          <Link href={shown.again}>
            <Button size="small">Back to the import</Button>
          </Link>
        ) : null}
        <Button size="small" onPress={clearImportReport}>
          Done
        </Button>
      </View>
    </View>
  );
}
