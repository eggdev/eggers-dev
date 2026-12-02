import { FormSection } from '@features/studio/components/bank-parts';
import { currentSuggestion, suggestionProblem } from '@repo/bank/contract/coach';
import type { CoachCheck } from '@repo/bank/contract/coach';
import {
  acceptSuggestion,
  dismissSuggestion,
  suggestWording,
} from '@repo/bank/contract/suggestions';
import type { SuggestionPart, WordingSuggestion } from '@repo/bank/contract/suggestions';
import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import { useCommand, usePendingCommand } from '@repo/sync/ui/sync-provider';
import { useRef, useState } from 'react';
import { View } from 'react-native';

/**
 * The writing coach on a screen: a short list of what a recruiter or a
 * parser looks for and does not find, each with a plain fix. The owner
 * fixes the words; the list follows as they type.
 */
export function CoachList({
  checks,
  done,
}: {
  readonly checks: ReadonlyArray<CoachCheck>;
  /** The line when nothing is left to fix. */
  readonly done: string;
}) {
  return (
    <FormSection title="Writing coach">
      {checks.length === 0 ? (
        <View className="flex-row items-start gap-2">
          <Icon name="check" className="mt-0.5 text-fg-muted" />
          <Text variant="caption" tone="muted" className="min-w-0 flex-1 text-pretty">
            {done}
          </Text>
        </View>
      ) : (
        <View role="list" aria-label="Writing coach" className="gap-3">
          {checks.map((check) => (
            <View
              key={check.key}
              role="listitem"
              className="gap-0.5 border-l-2 border-line-strong pl-3"
            >
              <Text variant="label" className="font-medium text-pretty">
                {check.problem}
              </Text>
              <Text variant="caption" tone="muted" className="text-pretty">
                {check.fix}
              </Text>
            </View>
          ))}
        </View>
      )}
    </FormSection>
  );
}

/** A suggestion that passed the check: its text to edit, and Accept and Dismiss. Cmd+Enter accepts. */
function ReadySuggestion({
  suggestion,
  name,
  onAccept,
  onDismiss,
}: {
  readonly suggestion: WordingSuggestion;
  readonly name: string;
  readonly onAccept: (text: string) => void;
  readonly onDismiss: () => void;
}) {
  const [edited, setEdited] = useState(suggestion.text);
  const blank = edited.trim() === '';
  const take = () => {
    if (!blank) {
      onAccept(edited);
    }
  };
  return (
    <View className="gap-3 rounded-surface border border-line-strong bg-surface p-3">
      <TextField
        label={`Suggested ${name}`}
        hint="Built only from what this project says. Edit it if you like. Nothing changes until you accept."
        value={edited}
        multiline
        autoComplete="off"
        onChangeText={setEdited}
        onSubmit={take}
      />
      <View className="flex-row flex-wrap gap-2">
        <Button variant="primary" size="small" disabled={blank} onPress={take}>
          Accept
        </Button>
        <Button size="small" onPress={onDismiss}>
          Dismiss
        </Button>
      </View>
    </View>
  );
}

/** A suggestion that the server did not keep: why, and Dismiss. */
function FailedSuggestion({
  suggestion,
  onDismiss,
}: {
  readonly suggestion: WordingSuggestion;
  readonly onDismiss: () => void;
}) {
  return (
    <View className="gap-2 rounded-surface border border-line bg-surface p-3">
      <Text variant="caption" tone="muted" className="text-pretty">
        {suggestionProblem(suggestion.problem)}
      </Text>
      <Button size="small" className="self-start" onPress={onDismiss}>
        Dismiss
      </Button>
    </View>
  );
}

/**
 * The suggestion of stronger wording for one text: a button that asks the
 * model, then the suggestion to accept, edit or dismiss. The server keeps
 * only a suggestion that adds nothing to the project, so a refused one
 * shows its reason and no text. Nothing changes until the owner accepts,
 * and the accepted text is the owner's own from then on. `name` is the text
 * as the screen reader says it, such as "Result" or "fact 2". After an
 * accept or a dismiss, the focus returns to the button.
 */
export function SuggestWording({
  part,
  recordId,
  text,
  name,
  suggestion,
  track,
}: {
  readonly part: SuggestionPart;
  readonly recordId: string;
  /** The text as the store holds it now. */
  readonly text: string;
  readonly name: string;
  readonly suggestion: WordingSuggestion | undefined;
  readonly track: (transactionId: string) => void;
}) {
  const ask = usePendingCommand(suggestWording);
  const accept = useCommand(acceptSuggestion);
  const dismiss = useCommand(dismissSuggestion);
  const shown = currentSuggestion(suggestion, text);
  const button = useRef<View>(null);
  const writing = ask.pending || shown?.state === 'writing';
  const empty = text.trim() === '';
  const settle = (transactionId: string) => {
    track(transactionId);
    button.current?.focus();
  };
  const action = writing ? 'Writing a suggestion' : 'Suggest stronger wording';
  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap items-center gap-2">
        <Button
          ref={button}
          size="small"
          disabled={empty || writing}
          aria-label={`${action}: ${name}`}
          aria-busy={writing || undefined}
          onPress={() => {
            if (!empty && !writing) {
              track(ask.run({ part, recordId }));
            }
          }}
        >
          {writing ? `${action}…` : action}
        </Button>
        {empty ? (
          <Text variant="caption" tone="subtle">
            Write it first. The studio rewords only what you wrote.
          </Text>
        ) : null}
        {ask.refused && !writing && !empty ? (
          <Text variant="caption" tone="danger" className="text-pretty">
            {ask.refused.reason}
          </Text>
        ) : null}
      </View>
      <View role="status" aria-live="polite">
        {shown?.state === 'failed' ? (
          <FailedSuggestion
            suggestion={shown}
            onDismiss={() => settle(dismiss({ id: shown.id }))}
          />
        ) : null}
        {shown?.state === 'ready' ? (
          <ReadySuggestion
            key={shown.updatedAt}
            suggestion={shown}
            name={name}
            onAccept={(edited) => settle(accept({ id: shown.id, text: edited }))}
            onDismiss={() => settle(dismiss({ id: shown.id }))}
          />
        ) : null}
      </View>
    </View>
  );
}
