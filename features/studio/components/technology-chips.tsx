import { projectsLabel } from '@features/studio/components/bank-parts';
import type { TechnologyUse } from '@repo/bank/contract/technology-rollup';
import { cn } from '@repo/design-system/ui/cn';
import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import { View } from 'react-native';

/** The outline of a chip: a pill of one control high, as a filter in a list is. */
export const chip = 'min-h-9 flex-row items-center rounded-pill border pl-3';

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
          aria-label={`${use.name}, ${projectsLabel(use.count)}`}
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
