import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import {
  fieldProblem,
  linkProblem,
  previewImageAddress,
  webAddress,
} from '@repo/profile/contract/checks';
import { profileLimits } from '@repo/profile/contract/profile';
import type { ProfileLink, ProfileTextField } from '@repo/profile/contract/profile';
import type { ComponentProps } from 'react';
import { useRef, useState } from 'react';
import { View } from 'react-native';

/**
 * The fields of the profile form. Each field keeps what the owner types and
 * saves it after a short pause and when it loses the focus, so no Save button
 * stands between the owner and the profile. A value that the profile does not
 * take is never saved: the field says how to fix it once the owner leaves it.
 */

/** How long a field waits after the last key before it saves. */
const typingPause = 500;

/** An edit of the profile: the fields that change. The form runs it as one command. */
export type ProfileEdit = Partial<Record<ProfileTextField, string>> & {
  readonly links?: ReadonlyArray<ProfileLink>;
  readonly showInSearch?: boolean;
};

/** The fields that hold an address or a code, not prose, so nothing corrects them. */
const plainFields: ReadonlySet<ProfileTextField> = new Set(['email', 'phone', 'previewImage']);

/** A valid value as the profile stores it: trimmed, and an image address with its scheme. */
function storedValue(field: ProfileTextField, text: string): string {
  const trimmed = text.trim();
  return field === 'previewImage' ? (previewImageAddress(trimmed) ?? trimmed) : trimmed;
}

/**
 * A timer that saves after a pause, and a save on demand. A page that the
 * owner leaves mid-word saves on `pagehide`, so the last keys are not lost.
 */
function useSaveAfterPause() {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<(() => void) | null>(null);
  const now = () => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
    }
    timer.current = null;
    latest.current?.();
    latest.current = null;
  };
  const onPageHide = () => {
    if (timer.current !== null) {
      now();
    }
  };
  return {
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

type InputProps = Pick<
  ComponentProps<typeof TextField>,
  | 'autoComplete'
  | 'inputMode'
  | 'keyboardType'
  | 'textContentType'
  | 'autoCapitalize'
  | 'multiline'
  | 'placeholder'
>;

/**
 * One text field of the profile. `value` is what the profile holds. While the
 * owner types, the field shows the typed text and saves it after a pause. An
 * error shows only after the owner leaves the field, and goes as soon as the
 * text is fixed. `note` writes a quiet line under the field from the shown
 * text, such as a count. `onDraft` hears each key, and null once the field
 * shows the profile again, so a preview beside it can follow the typing.
 */
export function ProfileField({
  field,
  label,
  hint,
  value,
  save,
  note,
  onDraft,
  ...input
}: InputProps & {
  readonly field: ProfileTextField;
  readonly label: string;
  readonly hint?: string;
  readonly value: string;
  readonly save: (edit: ProfileEdit) => void;
  readonly note?: (shown: string) => string | undefined;
  readonly onDraft?: (text: string | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [showError, setShowError] = useState(false);
  const shown = draft ?? value;
  const problem = fieldProblem(field, shown);
  const commit = (text: string) => {
    const next = storedValue(field, text);
    if (fieldProblem(field, next) === undefined && next !== value) {
      const edit: ProfileEdit = { [field]: next };
      save(edit);
    }
  };
  const pause = useSaveAfterPause();
  const plain = plainFields.has(field);
  return (
    <TextField
      label={label}
      hint={hint}
      error={showError ? problem : undefined}
      note={note?.(shown)}
      value={shown}
      maxLength={profileLimits[field]}
      spellCheck={!plain}
      autoCorrect={!plain}
      {...input}
      onChangeText={(text) => {
        setDraft(text);
        onDraft?.(text);
        if (showError && fieldProblem(field, text) === undefined) {
          setShowError(false);
        }
        pause.later(() => commit(text));
      }}
      onFocus={() => pause.watchPage()}
      onBlur={() => {
        pause.unwatchPage();
        pause.now(() => commit(shown));
        setShowError(problem !== undefined);
        // A valid value is in the profile now, so the field shows the profile again.
        if (problem === undefined) {
          setDraft(null);
          onDraft?.(null);
        }
      }}
    />
  );
}

/** A link with no text and no address is a row the owner has not filled. It is not saved. */
const filled = (link: ProfileLink) => link.label.trim() !== '' || link.url.trim() !== '';

/** The links as the profile stores them: no empty row, each part trimmed, each address with its scheme. */
function storedLinks(rows: ReadonlyArray<ProfileLink>): ReadonlyArray<ProfileLink> {
  return rows.filter(filled).map((link) => ({
    label: link.label.trim(),
    url: webAddress(link.url) ?? link.url.trim(),
  }));
}

const sameLinks = (a: ReadonlyArray<ProfileLink>, b: ReadonlyArray<ProfileLink>) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * The links of the contact details: a short list of a text and a web
 * address each, which the owner adds to and removes from. The list saves
 * whole, and only when each row is valid. A row shows its error once the
 * owner leaves its address.
 */
export function LinksField({
  value,
  save,
}: {
  readonly value: ReadonlyArray<ProfileLink>;
  readonly save: (edit: ProfileEdit) => void;
}) {
  const [draft, setDraft] = useState<ReadonlyArray<ProfileLink> | null>(null);
  const [checked, setChecked] = useState<ReadonlySet<number>>(new Set());
  const rows = draft ?? value;
  const commit = (next: ReadonlyArray<ProfileLink>) => {
    const stored = storedLinks(next);
    if (next.every((link) => linkProblem(link) === undefined) && !sameLinks(stored, value)) {
      save({ links: stored });
    }
  };
  const pause = useSaveAfterPause();
  const change = (index: number, part: keyof ProfileLink, text: string) => {
    const next = rows.map((link, at) => (at === index ? { ...link, [part]: text } : link));
    setDraft(next);
    pause.later(() => commit(next));
  };
  const leave = (index: number, part: keyof ProfileLink) => {
    pause.unwatchPage();
    pause.now(() => commit(rows));
    if (part === 'url' || rows[index]?.url.trim()) {
      setChecked(new Set([...checked, index]));
    }
  };
  const remove = (index: number) => {
    const next = rows.filter((_, at) => at !== index);
    setDraft(next);
    setChecked(new Set([...checked].filter((at) => at < index)));
    pause.now(() => commit(next));
  };
  const full = rows.length >= profileLimits.links;
  return (
    <View className="gap-3">
      <View className="gap-1">
        <Text variant="label" tone="muted" role="heading" aria-level={3}>
          Links
        </Text>
        <Text variant="caption" tone="muted" className="text-pretty">
          Your site, your code or a profile elsewhere. The text is what your public page shows.
        </Text>
      </View>
      {rows.map((link, index) => {
        const problem = checked.has(index) ? linkProblem(link) : undefined;
        const number = index + 1;
        return (
          <View
            key={number}
            role="group"
            aria-label={`Link ${number}`}
            className="flex-row items-start gap-2 rounded-surface border border-line p-3"
          >
            <View className="min-w-0 flex-1 gap-3 desktop:flex-row">
              <TextField
                label="Text"
                className="desktop:w-40"
                value={link.label}
                placeholder="My site"
                maxLength={profileLimits.linkLabel}
                autoComplete="off"
                onChangeText={(text) => change(index, 'label', text)}
                onFocus={() => pause.watchPage()}
                onBlur={() => leave(index, 'label')}
              />
              <TextField
                label="Web address"
                className="min-w-0 desktop:flex-1"
                value={link.url}
                placeholder="https://example.com"
                error={problem}
                maxLength={profileLimits.linkUrl}
                autoComplete="url"
                inputMode="url"
                keyboardType="url"
                textContentType="URL"
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                onChangeText={(text) => change(index, 'url', text)}
                onFocus={() => pause.watchPage()}
                onBlur={() => leave(index, 'url')}
              />
            </View>
            <View className="pt-7">
              <Button
                size="icon"
                aria-label={`Remove link ${number}`}
                onPress={() => remove(index)}
              >
                <Icon name="x" className="text-fg-muted" />
              </Button>
            </View>
          </View>
        );
      })}
      <View className="flex-row items-center gap-3">
        <Button
          size="small"
          disabled={full}
          onPress={() => setDraft([...rows, { label: '', url: '' }])}
        >
          <Icon name="plus" className="text-fg-muted" />
          <Text variant="label" className="ml-1.5 font-medium">
            Add a link
          </Text>
        </Button>
        {full ? (
          <Text variant="caption" tone="muted">
            {`You can keep up to ${profileLimits.links} links.`}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
