import {
  addTechnology,
  bankLimits,
  confirmTechnology,
  dismissTechnology,
  removeTechnology,
} from '@repo/bank/contract/bank';
import type { ProjectTechnology } from '@repo/bank/contract/bank';
import { catalogMatches, technologyOf } from '@repo/bank/contract/technologies';
import type { TechnologyUse } from '@repo/bank/contract/technology-rollup';
import { Button } from '@repo/design-system/ui/button';
import { cn } from '@repo/design-system/ui/cn';
import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import { useCommand } from '@repo/sync/ui/sync-provider';
import { useId, useState } from 'react';
import { View } from 'react-native';

/** The outline of a chip: a pill of one control high, as a filter in a list is. */
const chip = 'min-h-9 flex-row items-center rounded-pill border pl-3';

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
}: {
  readonly projectId: string;
  readonly taken: ReadonlySet<string>;
  readonly track: (transactionId: string) => void;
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
  };
  // A name the catalog lacks is offered as typed only when the catalog offers nothing, so a typo
  // does not sit beside the right name.
  const typedKey = offers.length === 0 ? technologyOf(typed)?.key : undefined;
  const typedIsNew = typedKey !== undefined && !taken.has(typedKey);
  return (
    <View className="gap-2">
      <TextField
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
}: {
  readonly technology: ProjectTechnology;
  /** The ID of the line that shows the passage of the suggestion the owner points at. */
  readonly passageId: string;
  readonly onShow: (id: string) => void;
  readonly track: (transactionId: string) => void;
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
        size="icon"
        className={chipAction}
        aria-label={`Confirm ${technology.name}`}
        onPress={() => track(confirm({ id: technology.id }))}
      >
        <Icon name="check" className="text-fg-muted" />
      </Button>
      <Button
        size="icon"
        className={chipAction}
        aria-label={`Dismiss ${technology.name}`}
        onPress={() => track(dismiss({ id: technology.id }))}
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
 * moves for one row of them.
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
                size="icon"
                className={chipAction}
                aria-label={`Remove ${technology.name}`}
                onPress={() => track(remove({ id: technology.id }))}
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
      <AddTechnology projectId={projectId} taken={taken} track={track} />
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

/** The confirmed technologies of the projects of a role, with the count of projects of each. */
export function TechnologySummary({ uses }: { readonly uses: ReadonlyArray<TechnologyUse> }) {
  if (uses.length === 0) {
    return (
      <Text variant="caption" tone="muted" className="text-pretty">
        No confirmed technologies yet. Add or confirm them on each project.
      </Text>
    );
  }
  return (
    <View role="list" aria-label="Technologies of this role" className="flex-row flex-wrap gap-2">
      {uses.map((use) => (
        <View
          role="listitem"
          key={use.key}
          className={cn(chip, 'gap-2 border-line bg-surface pr-3')}
          aria-label={`${use.name}, ${use.count === 1 ? '1 project' : `${use.count} projects`}`}
        >
          <Text variant="caption" className="font-medium">
            {use.name}
          </Text>
          <Text variant="caption" tone="subtle" className="tabular-nums">
            {use.count}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** One technology of a posting, matched with the bank: `count` 0 is one the bank lacks. */
type PostingTechnology = {
  readonly key: string;
  readonly name: string;
  readonly count: number;
};

const projectsLabel = (count: number) => (count === 1 ? '1 project' : `${count} projects`);

/**
 * The technologies of a posting on its fit rating: first the ones in the
 * bank, each with the number of projects that use it, then the ones the bank
 * lacks, as dashed chips under their own label. It shows nothing for a
 * posting that names none. It shows with the rest of the rating, so it moves
 * nothing below it as it appears.
 */
export function PostingTechnologies({
  technologies,
}: {
  readonly technologies: ReadonlyArray<PostingTechnology>;
}) {
  if (technologies.length === 0) {
    return null;
  }
  const matched = technologies.filter((technology) => technology.count > 0);
  const missing = technologies.filter((technology) => technology.count === 0);
  return (
    <View className="gap-3">
      {matched.length > 0 ? (
        <View className="gap-2">
          <Text variant="caption" tone="subtle">
            In your bank
          </Text>
          <View
            role="list"
            aria-label="Technologies in your bank"
            className="flex-row flex-wrap gap-2"
          >
            {matched.map((technology) => (
              <View
                role="listitem"
                key={technology.key}
                aria-label={`${technology.name}, ${projectsLabel(technology.count)}`}
                className={cn(chip, 'gap-2 border-line bg-surface pr-3')}
              >
                <Text variant="caption" className="font-medium">
                  {technology.name}
                </Text>
                <Text variant="caption" tone="subtle" className="tabular-nums">
                  {projectsLabel(technology.count)}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
      {missing.length > 0 ? (
        <View className="gap-2">
          <Text variant="caption" tone="subtle">
            Not in your bank
          </Text>
          <View
            role="list"
            aria-label="Technologies not in your bank"
            className="flex-row flex-wrap gap-2"
          >
            {missing.map((technology) => (
              <View
                role="listitem"
                key={technology.key}
                aria-label={`${technology.name}, not in your bank`}
                className={cn(chip, 'gap-1.5 border-dashed border-line-strong bg-transparent pr-3')}
              >
                <Icon name="x" className="text-fg-subtle" />
                <Text variant="caption" tone="muted" className="font-medium">
                  {technology.name}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}
