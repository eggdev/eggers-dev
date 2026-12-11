import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import { useLastRejection, usePending } from '@repo/sync/ui/sync-provider';
import type { ComponentProps } from 'react';
import { createContext, use, useCallback, useRef, useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';

/**
 * How the studio forms save: each field keeps what the owner types and saves
 * it after a short pause and when it loses the focus, so no Save button
 * stands between the owner and the information. A value that does not fit is
 * never saved: the field says how to fix it once the owner leaves it. One
 * quiet status line per screen says where the edits are. The profile and the
 * knowledge bank both use this module.
 */

/** How long a field waits after the last key before it saves. */
const typingPause = 500;

/**
 * A timer that saves after a pause, and a save on demand. A page that the
 * owner leaves mid-word saves on `pagehide`, so the last keys are not lost.
 */
export function useSaveAfterPause(discardOnUnmount = false) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<(() => void) | null>(null);
  const now = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
    }
    timer.current = null;
    latest.current?.();
    latest.current = null;
  }, []);
  const onPageHide = useCallback(() => {
    if (timer.current !== null) {
      now();
    }
  }, [now]);
  const fieldRef = useCallback(
    (field: unknown) => {
      if (field !== null) {
        return;
      }
      globalThis.removeEventListener?.('pagehide', onPageHide);
      if (discardOnUnmount && timer.current !== null) {
        clearTimeout(timer.current);
        timer.current = null;
        latest.current = null;
      }
    },
    [discardOnUnmount, onPageHide],
  );
  return {
    fieldRef,
    later: (next: () => void) => {
      latest.current = next;
      if (timer.current !== null) {
        clearTimeout(timer.current);
      }
      timer.current = setTimeout(now, typingPause);
    },
    now: (next: () => void) => {
      latest.current = next;
      now();
    },
    watchPage: () => globalThis.addEventListener?.('pagehide', onPageHide),
    unwatchPage: () => globalThis.removeEventListener?.('pagehide', onPageHide),
  };
}

/**
 * Hears each key in a saved field under it, before the field saves. A screen
 * that deletes a record left blank uses it to know the owner touched it.
 */
export const FieldEdit = createContext<(() => void) | null>(null);

/** The props of the text field that a saved field passes on, such as the keyboard and autofill. */
type InputProps = Omit<
  ComponentProps<typeof TextField>,
  'value' | 'onChangeText' | 'onFocus' | 'onBlur' | 'error' | 'note' | 'label' | 'hint'
>;

const trimmed = (text: string) => text.trim();

/**
 * One text field that saves itself. `value` is what the store holds. While
 * the owner types, the field shows the typed text and saves it after a
 * pause. `problemOf` says why a text cannot be saved; its error shows only
 * after the owner leaves the field, and goes as soon as the text is fixed.
 * `storedOf` turns a valid text into the stored value, trimmed by default.
 * `note` writes a quiet line under the field from the shown text, such as a
 * count. `onDraft` hears each key, and null once the field shows the store
 * again, so a preview beside it can follow the typing.
 */
export function SavedField({
  label,
  hint,
  value,
  save,
  problemOf,
  showProblemImmediately = false,
  discardOnUnmount = false,
  storedOf = trimmed,
  note,
  onDraft,
  onBlur,
  ...input
}: InputProps & {
  readonly label: string;
  readonly hint?: string;
  readonly value: string;
  readonly save: (value: string) => void;
  readonly problemOf?: (text: string) => string | undefined;
  readonly showProblemImmediately?: boolean;
  readonly discardOnUnmount?: boolean;
  readonly storedOf?: (text: string) => string;
  readonly note?: (shown: string) => string | undefined;
  readonly onDraft?: (text: string | null) => void;
  /** Runs after the field saves on blur. */
  readonly onBlur?: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [showError, setShowError] = useState(false);
  const shown = draft ?? value;
  const problem = problemOf?.(shown);
  const commit = (text: string) => {
    const next = storedOf(text);
    if (problemOf?.(next) === undefined && next !== value) {
      save(next);
    }
  };
  const { fieldRef, later, now, watchPage, unwatchPage } = useSaveAfterPause(discardOnUnmount);
  const edited = use(FieldEdit);
  return (
    <TextField
      ref={fieldRef}
      label={label}
      hint={hint}
      error={showError || showProblemImmediately ? problem : undefined}
      note={note?.(shown)}
      value={shown}
      {...input}
      onChangeText={(text) => {
        edited?.();
        setDraft(text);
        onDraft?.(text);
        if (showError && problemOf?.(text) === undefined) {
          setShowError(false);
        }
        later(() => commit(text));
      }}
      onFocus={watchPage}
      onBlur={() => {
        unwatchPage();
        now(() => commit(shown));
        setShowError(problem !== undefined);
        if (problem === undefined) {
          setDraft(null);
          onDraft?.(null);
        }
        onBlur?.();
      }}
    />
  );
}

/** Wakes a listener when the browser goes offline or comes back. A device has no such event. */
function watchOnline(listener: () => void) {
  globalThis.addEventListener?.('online', listener);
  globalThis.addEventListener?.('offline', listener);
  return () => {
    globalThis.removeEventListener?.('online', listener);
    globalThis.removeEventListener?.('offline', listener);
  };
}

const readOnline = () => globalThis.navigator?.onLine !== false;
const onlineOnServer = () => true;

/** Whether the browser has a network. The server render and a device count as online. */
function useOnline(): boolean {
  return useSyncExternalStore(watchOnline, readOnline, onlineOnServer);
}

/**
 * The state of the saves of one screen, for its status line. A screen passes
 * the transaction ID of each command it runs to `track`. The line follows
 * the last one: the server answers the transactions of a device in order, so
 * when the last one is in, each one before it is too. A refusal of the last
 * one says why.
 */
export function useSaving() {
  const [last, setLast] = useState<string>();
  const pending = usePending(last);
  const rejection = useLastRejection();
  return {
    track: (transactionId: string) => {
      setLast(transactionId);
      return transactionId;
    },
    pending,
    refused:
      rejection !== undefined && rejection.transactionId === last ? rejection.reason : undefined,
    edited: last !== undefined,
  };
}

/**
 * One quiet line that says where the owner's edits are. "Saving…" while the
 * server has not confirmed the last edit, and "All changes saved" once it
 * has. Offline, the edit waits on the device, and the sync engine sends it
 * when the network comes back. A refusal says why, and the store keeps its
 * old value.
 */
export function SaveStatus({
  pending,
  refused,
  edited,
}: {
  readonly pending: boolean;
  readonly refused: string | undefined;
  readonly edited: boolean;
}) {
  const online = useOnline();
  let line = 'Changes save as you type.';
  if (refused) {
    line = `Not saved. ${refused}`;
  } else if (pending && !online) {
    line = 'Offline. Changes are kept on this device.';
  } else if (pending) {
    line = 'Saving…';
  } else if (edited) {
    line = 'All changes saved';
  }
  return (
    <View className="min-h-6 flex-row items-center gap-1.5">
      {line === 'All changes saved' ? <Icon name="check" className="text-fg-muted" /> : null}
      <Text
        role="status"
        aria-live="polite"
        variant="caption"
        tone={refused ? 'danger' : 'muted'}
        className="text-pretty"
      >
        {line}
      </Text>
    </View>
  );
}
