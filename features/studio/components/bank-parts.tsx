import { FieldEdit, useSaveAfterPause } from '@features/studio/components/autosave';
import { markPrivate } from '@repo/bank/contract/bank';
import type { BankKind } from '@repo/bank/contract/bank';
import { monthLabels, monthOf, partsOf, yearRange } from '@repo/bank/contract/checks';
import { Button } from '@repo/design-system/ui/button';
import { cn } from '@repo/design-system/ui/cn';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { Icon } from '@repo/design-system/ui/icon';
import { Select } from '@repo/design-system/ui/select';
import { Switch } from '@repo/design-system/ui/switch';
import { Text } from '@repo/design-system/ui/text';
import { FieldError, TextField } from '@repo/design-system/ui/text-field';
import { usePendingCommand } from '@repo/sync/ui/sync-provider';
import type { ReactNode } from 'react';
import { use, useId, useState } from 'react';
import { Platform, View } from 'react-native';

/** A group of a bank form under its heading, as the profile form groups its fields. */
export function FormSection({
  title,
  action,
  children,
}: {
  readonly title: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}) {
  return (
    <View className="gap-5">
      <View className="min-h-9 flex-row items-end justify-between gap-3 border-b border-line pb-2">
        <Text variant="label" role="heading" aria-level={2} className="font-semibold">
          {title}
        </Text>
        {action}
      </View>
      {children}
    </View>
  );
}

/**
 * The "Private" mark of one record of the bank, with the wait that it
 * needs. The mark touches the invariant that nothing private reaches the
 * public page, so its command waits for the server. Until the server
 * answers, the control shows the new state as pending, and `track` gives
 * the run to the status line of the screen.
 */
function usePrivateMark(
  record: BankKind,
  id: string,
  stored: boolean,
  track: (transactionId: string) => void,
) {
  const { run, pending } = usePendingCommand(markPrivate);
  const [wanted, setWanted] = useState(stored);
  return {
    checked: pending ? wanted : stored,
    pending,
    set: (next: boolean) => {
      setWanted(next);
      track(run({ record, id, private: next }));
    },
  };
}

/** The "Private" switch of a role, a project, a school or a certification, with what it keeps off the public page. */
export function PrivateSwitch({
  record,
  id,
  stored,
  hint,
  track,
}: {
  readonly record: Exclude<BankKind, 'fact'>;
  readonly id: string;
  readonly stored: boolean;
  readonly hint: string;
  readonly track: (transactionId: string) => void;
}) {
  const mark = usePrivateMark(record, id, stored, track);
  return (
    <Switch
      label="Private"
      hint={mark.pending ? 'Saving. Your public page follows the mark once it is saved.' : hint}
      checked={mark.checked}
      onCheckedChange={(next) => mark.set(next)}
    />
  );
}

/**
 * The "Private" toggle of one fact in a list: a small button with the lock
 * and the word, pressed while the fact is private. Its name is the same in
 * both states, and `aria-pressed` says which one it is in.
 */
export function PrivateToggle({
  id,
  stored,
  name,
  track,
}: {
  readonly id: string;
  readonly stored: boolean;
  /** The accessible name, the same in both states, such as "Keep fact 2 private". */
  readonly name: string;
  readonly track: (transactionId: string) => void;
}) {
  const mark = usePrivateMark('fact', id, stored, track);
  return (
    <Button
      size="small"
      aria-label={name}
      aria-pressed={mark.checked}
      aria-busy={mark.pending || undefined}
      onPress={() => mark.set(!mark.checked)}
      className={cn(
        'gap-1.5 px-2.5',
        mark.checked ? 'border-fg-subtle bg-press' : 'border-transparent bg-transparent',
      )}
    >
      <Icon name="lock" className={mark.checked ? 'text-fg' : 'text-fg-subtle'} />
      <Text variant="caption" tone={mark.checked ? 'default' : 'muted'} className="font-medium">
        Private
      </Text>
    </Button>
  );
}

const monthOptions = [
  { value: '', label: 'Month' },
  ...monthLabels.map((label, index) => ({ value: String(index + 1), label })),
];

/** What the owner has chosen of a month so far: the month number and the typed year. */
type MonthDraft = { readonly month: string; readonly year: string };

function draftOf(value: string): MonthDraft {
  const parts = partsOf(value);
  return parts ? { month: String(parts.month), year: String(parts.year) } : { month: '', year: '' };
}

/** The stored month of a draft: `YYYY-MM`, '' when both parts are empty, or undefined when it is not one yet. */
function storedOf(draft: MonthDraft): string | undefined {
  const year = draft.year.trim();
  if (draft.month === '' && year === '') {
    return '';
  }
  if (draft.month === '' || !/^\d{4}$/u.test(year)) {
    return undefined;
  }
  return monthOf(Number(year), Number(draft.month));
}

/** Why a draft is not a month yet, as a sentence for the owner, or undefined. */
function draftProblem(draft: MonthDraft): string | undefined {
  const year = draft.year.trim();
  if (draft.month === '' && year === '') {
    return undefined;
  }
  if (draft.month === '') {
    return 'Choose the month too.';
  }
  if (!/^\d{4}$/u.test(year)) {
    return 'Type the year with four digits, such as 2021.';
  }
  const number = Number(year);
  return number < yearRange.first || number > yearRange.last
    ? `Type a year from ${yearRange.first} to ${yearRange.last}.`
    : undefined;
}

/**
 * A month and a year: the browser's own select for the month, and a short
 * field for the year, so a phone and a desktop each use what they know. It
 * saves as soon as both parts make a month that `problemOf` takes, and the
 * year waits for a pause in typing, as a text field does. Clearing both
 * parts saves no month. An error shows once the owner leaves the year.
 */
export function MonthField({
  label,
  hint,
  value,
  save,
  problemOf,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly value: string;
  readonly save: (value: string) => void;
  /** Why a whole month cannot be saved, such as an end before the start. */
  readonly problemOf: (value: string) => string | undefined;
}) {
  const id = useId();
  const [draft, setDraft] = useState<MonthDraft | null>(null);
  const [showError, setShowError] = useState(false);
  const shown = draft ?? draftOf(value);
  const stored = storedOf(shown);
  const problem = draftProblem(shown) ?? (stored === undefined ? undefined : problemOf(stored));
  const pause = useSaveAfterPause();
  const edited = use(FieldEdit);
  const commit = (next: MonthDraft) => {
    const month = storedOf(next);
    if (
      month !== undefined &&
      draftProblem(next) === undefined &&
      !problemOf(month) &&
      month !== value
    ) {
      save(month);
    }
  };
  const error = showError ? problem : undefined;
  const described = [hint ? `${id}-hint` : '', error ? `${id}-error` : '']
    .filter(Boolean)
    .join(' ');
  return (
    <View className="gap-1.5">
      <FieldLabel htmlFor={`${id}-month`}>{label}</FieldLabel>
      {hint ? (
        <Text nativeID={`${id}-hint`} variant="caption" tone="muted" className="-mt-1 text-pretty">
          {hint}
        </Text>
      ) : null}
      <View className="flex-row gap-2">
        <Select
          id={`${id}-month`}
          aria-label={`${label} month`}
          aria-describedby={described || undefined}
          value={shown.month}
          options={monthOptions}
          invalid={error !== undefined}
          className="flex-1 desktop:max-w-48 desktop:flex-none desktop:basis-48"
          onChange={(month) => {
            edited?.();
            const next = { ...shown, month };
            setDraft(next);
            commit(next);
            // A choice is a whole step, so its error shows at once, and goes once it is fixed.
            setShowError(next.year.trim() !== '' && draftProblem(next) !== undefined);
          }}
        />
        <TextField
          variant="inline"
          label={`${label} year`}
          aria-describedby={described || undefined}
          aria-invalid={error ? true : undefined}
          value={shown.year}
          placeholder="Year"
          inputMode="numeric"
          keyboardType="number-pad"
          maxLength={4}
          autoComplete="off"
          autoCorrect={false}
          spellCheck={false}
          className={cn(
            'w-24 border bg-surface px-3',
            error ? 'border-danger' : 'border-line-strong',
            Platform.select({ web: 'hover:border-fg-subtle focus:border-focus' }),
          )}
          onChangeText={(year) => {
            edited?.();
            const next = { ...shown, year };
            setDraft(next);
            if (showError && draftProblem(next) === undefined) {
              setShowError(false);
            }
            pause.later(() => commit(next));
          }}
          onFocus={() => pause.watchPage()}
          onBlur={() => {
            pause.unwatchPage();
            pause.now(() => commit(shown));
            setShowError(problem !== undefined);
            if (problem === undefined) {
              setDraft(null);
            }
          }}
        />
      </View>
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
    </View>
  );
}

/** "1 fact" or "5 facts". */
export function factsLabel(count: number): string {
  return count === 1 ? '1 fact' : `${count} facts`;
}

/** "1 project" or "3 projects". */
export function projectsLabel(count: number): string {
  return count === 1 ? '1 project' : `${count} projects`;
}
