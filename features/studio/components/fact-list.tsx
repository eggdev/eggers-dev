import { SavedField } from '@features/studio/components/autosave';
import { PrivateToggle, factsLabel } from '@features/studio/components/bank-parts';
import { SuggestWording } from '@features/studio/components/coach-parts';
import { isStatsFact } from '@repo/bank/contract/agent-stats';
import { addFact, deleteFact, editFact } from '@repo/bank/contract/bank';
import type { Fact } from '@repo/bank/contract/bank';
import { bankLimits } from '@repo/bank/contract/limits';
import { suggestionIdOf } from '@repo/bank/contract/suggestions';
import type { WordingSuggestion } from '@repo/bank/contract/suggestions';
import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { InlineConfirm } from '@repo/design-system/ui/inline-confirm';
import { Text } from '@repo/design-system/ui/text';
import { useCommand, useStampedCommand } from '@repo/sync/ui/sync-provider';
import { useRef, useState } from 'react';
import { View } from 'react-native';

/**
 * The facts of one project, as a list that the owner edits in place. Each
 * fact saves itself as the owner types. Enter in a fact that holds text
 * saves it and adds the next one, as a list editor does: a fact is one
 * sentence, so it needs no new line. "Add a fact" adds an empty fact with
 * the focus in it. Each fact has its own "Private" toggle, a delete that
 * asks first, and the writing coach's suggestion of stronger wording. A
 * delete takes the row away, so the focus moves to "Add a fact". A fact that
 * the agent stats keep shows as text, not a field: its numbers are not
 * edited by hand. It keeps its "Private" toggle and its delete.
 */
export function FactList({
  projectId,
  facts,
  suggestions,
  hiddenByParent,
  track,
}: {
  readonly projectId: string;
  readonly facts: ReadonlyArray<Fact>;
  /** The writing coach's suggestions, by ID. */
  readonly suggestions: ReadonlyMap<string, WordingSuggestion>;
  /** Why every fact is off the public page already, such as a private project, or undefined. */
  readonly hiddenByParent?: string;
  readonly track: (transactionId: string) => void;
}) {
  const add = useStampedCommand(addFact);
  const edit = useCommand(editFact);
  const remove = useCommand(deleteFact);
  // The fact that takes the focus when it mounts: the one that the owner just added.
  const [focused, setFocused] = useState<string | null>(null);
  const addButton = useRef<View>(null);
  const addOne = () => {
    const input = add({ projectId });
    if (input) {
      setFocused(input.id);
    }
  };
  const privateCount = facts.filter((fact) => fact.private).length;
  return (
    <View className="gap-3">
      <Text variant="caption" tone="muted" className="text-pretty">
        {hiddenByParent ??
          (privateCount > 0
            ? `${factsLabel(facts.length)}, ${privateCount} private. A private fact stays off your public page.`
            : 'One true sentence each. A number helps. Press Enter to add the next one.')}
      </Text>
      {facts.length > 0 ? (
        <View role="list" aria-label="Facts" className="gap-2">
          {facts.map((fact, index) => {
            const number = index + 1;
            return (
              <View
                key={fact.id}
                role="listitem"
                className="flex-row flex-wrap items-start gap-2 rounded-surface border border-line bg-surface p-2"
              >
                {isStatsFact(fact) ? (
                  <View className="min-w-0 basis-full gap-1 px-2 py-2 desktop:flex-1 desktop:basis-0">
                    <Text variant="body" selectable aria-label={`Fact ${number}`}>
                      {fact.text}
                    </Text>
                    <Text variant="caption" tone="muted">
                      Kept up to date from your agent use
                    </Text>
                  </View>
                ) : (
                  <SavedField
                    variant="inline"
                    multiline
                    label={`Fact ${number}`}
                    value={fact.text}
                    save={(text) => track(edit({ id: fact.id, text }))}
                    maxLength={bankLimits.fact}
                    placeholder="Write one true sentence"
                    autoFocus={fact.id === focused}
                    blurOnSubmit
                    onSubmitEditing={(event) => {
                      if (event.nativeEvent.text.trim() !== '') {
                        addOne();
                      }
                    }}
                    className="field-sizing-content h-auto min-h-10 min-w-0 basis-full px-2 py-2 desktop:flex-1 desktop:basis-0"
                  />
                )}
                <View className="ml-auto flex-row items-center gap-2">
                  <PrivateToggle
                    id={fact.id}
                    stored={fact.private}
                    name={`Keep fact ${number} private`}
                    track={track}
                  />
                  <InlineConfirm
                    iconOnly
                    label={`Delete fact ${number}`}
                    question={
                      isStatsFact(fact)
                        ? 'Delete this fact? The daily refresh will not add it back.'
                        : 'Delete this fact?'
                    }
                    askingClassName="py-1"
                    onConfirm={() => {
                      track(remove({ id: fact.id }));
                      addButton.current?.focus();
                    }}
                  />
                </View>
                {fact.text.trim() === '' || isStatsFact(fact) ? null : (
                  <View className="basis-full px-2 pb-1">
                    <SuggestWording
                      part="fact"
                      recordId={fact.id}
                      text={fact.text}
                      name={`fact ${number}`}
                      suggestion={suggestions.get(suggestionIdOf('fact', fact.id))}
                      track={track}
                    />
                  </View>
                )}
              </View>
            );
          })}
        </View>
      ) : null}
      <Button ref={addButton} size="small" className="self-start" onPress={addOne}>
        <Icon name="plus" className="text-fg-muted" />
        <Text variant="label" className="ml-1.5 font-medium">
          Add a fact
        </Text>
      </Button>
    </View>
  );
}
