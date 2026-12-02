import { chip } from '@features/studio/components/technology-chips';
import {
  addTechnology,
  bankLimits,
  confirmTechnology,
  dismissTechnology,
  removeTechnology,
} from '@repo/bank/contract/bank';
import type { ProjectTechnology } from '@repo/bank/contract/bank';
import { catalogMatches, technologyOf } from '@repo/bank/contract/technologies';
import { Button } from '@repo/design-system/ui/button';
import { cn } from '@repo/design-system/ui/cn';
import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import { TextField, mayFocusField } from '@repo/design-system/ui/text-field';
import { useCommand } from '@repo/sync/ui/sync-provider';
import type { RefObject } from 'react';
import { useId, useRef, useState } from 'react';
import { View } from 'react-native';
import type { TextInput } from 'react-native';

/** An action inside a chip: an icon button with no box of its own. */
const chipAction = 'rounded-pill border-transparent bg-transparent';

/** By name, in any case, so the chips keep one order as the owner adds them. */
const byName = (a: ProjectTechnology, b: ProjectTechnology) =>
  a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

/**
 * The field that adds a technology: it offers the catalog names that start
 * with what the owner types, the best first. Enter adds the first offer, or
 * the typed name when the catalog has none. A name the project has already
 * is not offered.
 */
function AddTechnology({
  projectId,
  taken,
  track,
  field,
}: {
  readonly projectId: string;
  readonly taken: ReadonlySet<string>;
  readonly track: (transactionId: string) => void;
  readonly field: RefObject<TextInput | null>;
}) {
  const add = useCommand(addTechnology);
  const [typed, setTyped] = useState('');
  const offers = catalogMatches(typed, taken, 5);
  const addNamed = (name: string) => {
    const technology = technologyOf(name);
    if (technology) {
      track(add({ projectId, key: technology.key, name: technology.name }));
    }
    setTyped('');
    // A pressed offer leaves with the typed text, so the focus returns to the field.
    if (mayFocusField(true)) {
      field.current?.focus();
    }
  };
  // A name the catalog lacks is offered as typed only when the catalog offers nothing, so a typo
  // does not sit beside the right name.
  const typedKey = offers.length === 0 ? technologyOf(typed)?.key : undefined;
  const typedIsNew = typedKey !== undefined && !taken.has(typedKey);
  return (
    <View className="gap-2">
      <TextField
        ref={field}
        label="Add a technology"
        hint="Type a language, framework, database or tool, such as Next.js. Press Enter to add it."
        value={typed}
        onChangeText={setTyped}
        maxLength={bankLimits.technology}
        autoComplete="off"
        autoCorrect={false}
        autoCapitalize="none"
        blurOnSubmit={false}
        onSubmitEditing={() => {
          const first = offers[0];
          if (first) {
            addNamed(first.name);
          } else if (typed.trim() !== '') {
            addNamed(typed);
          }
        }}
      />
      {offers.length > 0 || typedIsNew ? (
        <View role="list" aria-label="Technologies to add" className="flex-row flex-wrap gap-2">
          {offers.map((entry) => (
            <View role="listitem" key={entry.key}>
              <Button
                size="small"
                aria-label={`Add ${entry.name}`}
                onPress={() => addNamed(entry.name)}
              >
                <Icon name="plus" className="text-fg-muted" />
                <Text variant="caption" className="ml-1.5 font-medium">
                  {entry.name}
                </Text>
                <Text variant="caption" tone="subtle" className="ml-1.5">
                  {entry.kind}
                </Text>
              </Button>
            </View>
          ))}
          {typedIsNew ? (
            <View role="listitem">
              <Button
                size="small"
                aria-label={`Add ${typed.trim()}`}
                onPress={() => addNamed(typed)}
              >
                <Icon name="plus" className="text-fg-muted" />
                <Text variant="caption" className="ml-1.5 font-medium">
                  {`Add “${typed.trim()}”`}
                </Text>
              </Button>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/**
 * One suggestion: its name, which shows the passage that names it on hover,
 * on focus and on a long press, with confirm and dismiss beside it.
 */
function Suggestion({
  technology,
  passageId,
  onShow,
  track,
  target,
  onLeave,
}: {
  readonly technology: ProjectTechnology;
  /** The ID of the line that shows the passage of the suggestion the owner points at. */
  readonly passageId: string;
  readonly onShow: (id: string) => void;
  readonly track: (transactionId: string) => void;
  /** Takes the confirm button, which gets the focus when a chip beside it leaves. */
  readonly target: (node: View | null) => void;
  /** Runs as the chip leaves the suggestions, before it goes. */
  readonly onLeave: () => void;
}) {
  const confirm = useCommand(confirmTechnology);
  const dismiss = useCommand(dismissTechnology);
  const show = () => onShow(technology.id);
  return (
    <View
      role="listitem"
      className={cn(chip, 'gap-0.5 border-dashed border-line-strong bg-transparent pl-1.5 pr-1')}
    >
      <Button
        size="small"
        aria-describedby={passageId}
        onHoverIn={show}
        onFocus={show}
        onLongPress={show}
        onPress={show}
        className="rounded-pill border-transparent bg-transparent px-1.5"
      >
        <Text variant="caption" tone="muted" className="font-medium">
          {technology.name}
        </Text>
      </Button>
      <Button
        ref={target}
        size="icon"
        className={chipAction}
        aria-label={`Confirm ${technology.name}`}
        onPress={() => {
          onLeave();
          track(confirm({ id: technology.id }));
        }}
      >
        <Icon name="check" className="text-fg-muted" />
      </Button>
      <Button
        size="icon"
        className={chipAction}
        aria-label={`Dismiss ${technology.name}`}
        onPress={() => {
          onLeave();
          track(dismiss({ id: technology.id }));
        }}
      >
        <Icon name="x" className="text-fg-muted" />
      </Button>
    </View>
  );
}

/**
 * The technologies of one project. The confirmed ones show as chips that the
 * owner removes, and only they count. The field adds one by name. The
 * suggestions that the studio found in the project's words show apart, as
 * dashed chips, with the passage of the one the owner points at. The space
 * of the suggestions stays the same while they arrive, so nothing below
 * moves for one row of them. A chip that leaves passes the focus to the chip
 * beside it, or to the field when it was the last one.
 */
export function TechnologySection({
  projectId,
  technologies,
  track,
}: {
  readonly projectId: string;
  readonly technologies: ReadonlyArray<ProjectTechnology>;
  readonly track: (transactionId: string) => void;
}) {
  const remove = useCommand(removeTechnology);
  const [shown, setShown] = useState<string | null>(null);
  const passageId = useId();
  const field = useRef<TextInput>(null);
  // The button of each chip that takes the focus when a chip beside it leaves.
  const targets = useRef(new Map<string, View>());
  const target = (id: string) => (node: View | null) => {
    if (node) {
      targets.current.set(id, node);
    } else {
      targets.current.delete(id);
    }
  };
  const leave = (chips: ReadonlyArray<ProjectTechnology>, id: string) => {
    const index = chips.findIndex((item) => item.id === id);
    const next = chips[index + 1] ?? chips[index - 1];
    const node = next ? targets.current.get(next.id) : undefined;
    if (node) {
      node.focus();
    } else if (mayFocusField(true)) {
      field.current?.focus();
    }
  };
  const confirmed = technologies.filter((item) => item.status === 'confirmed').toSorted(byName);
  const suggested = technologies.filter((item) => item.status === 'suggested').toSorted(byName);
  const taken = new Set(
    technologies.filter((item) => item.status !== 'dismissed').map((item) => item.key),
  );
  const passage = suggested.find((item) => item.id === shown) ?? suggested[0];
  return (
    <View className="gap-5">
      {confirmed.length > 0 ? (
        <View role="list" aria-label="Technologies" className="flex-row flex-wrap gap-2">
          {confirmed.map((technology) => (
            <View
              role="listitem"
              key={technology.id}
              className={cn(chip, 'gap-1 border-line bg-surface pr-1')}
            >
              <Text variant="caption" className="font-medium">
                {technology.name}
              </Text>
              <Button
                ref={target(technology.id)}
                size="icon"
                className={chipAction}
                aria-label={`Remove ${technology.name}`}
                onPress={() => {
                  leave(confirmed, technology.id);
                  track(remove({ id: technology.id }));
                }}
              >
                <Icon name="x" className="text-fg-subtle" />
              </Button>
            </View>
          ))}
        </View>
      ) : (
        <Text variant="caption" tone="muted" className="text-pretty">
          No technologies yet. Only the ones you add or confirm count, for a fit rating and your
          public chat.
        </Text>
      )}
      <AddTechnology projectId={projectId} taken={taken} track={track} field={field} />
      <View className="min-h-28 gap-2">
        <Text variant="caption" tone="muted" className="font-medium">
          Suggested from your words
        </Text>
        {suggested.length > 0 ? (
          <>
            <View
              role="list"
              aria-label="Suggested technologies"
              className="flex-row flex-wrap gap-2"
            >
              {suggested.map((technology) => (
                <Suggestion
                  key={technology.id}
                  technology={technology}
                  passageId={passageId}
                  onShow={setShown}
                  track={track}
                  target={target(technology.id)}
                  onLeave={() => leave(suggested, technology.id)}
                />
              ))}
            </View>
            <Text
              variant="caption"
              tone="subtle"
              nativeID={passageId}
              numberOfLines={3}
              aria-live="polite"
              className="text-pretty"
            >
              {passage ? `${passage.name}: “${passage.evidence}”` : ''}
            </Text>
          </>
        ) : (
          <Text variant="caption" tone="subtle" className="text-pretty">
            When the project or its facts name a technology, the studio suggests it here for you to
            confirm or dismiss.
          </Text>
        )}
      </View>
    </View>
  );
}
