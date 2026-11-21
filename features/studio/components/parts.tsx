import { useStudioRouter } from '@features/studio/components/studio-router';
import type { Job } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import { Icon } from '@repo/design-system/ui/icon';
import { ListLink } from '@repo/design-system/ui/list';
import { Text } from '@repo/design-system/ui/text';
import type { ReactNode } from 'react';
import { View } from 'react-native';

/** The column of a detail screen: a readable line length, centered in the panel. */
export const detailColumn = 'mx-auto w-full max-w-xl gap-8 px-4 py-6 desktop:px-0 desktop:py-10';

/**
 * One job in a list: the score at the left, the title, the company and the
 * place, and the recommendation at the right. On a phone the title takes up
 * to two lines over the company. On a desktop the company moves to a column.
 */
export function JobRow({ job }: { readonly job: Job }) {
  const { Link } = useStudioRouter();
  const recommendation = job.recommendation ?? 'Not rated';
  const marks: ReadonlyArray<string> = [
    ...(job.isNew ? ['New'] : []),
    ...(job.stage === 'Saved' ? ['Saved'] : []),
  ];
  const mark = marks[0];
  return (
    <Link href={studioPaths.job(job.id)}>
      <ListLink className="items-start desktop:items-center">
        <Text
          variant="caption"
          aria-label={job.score === null ? undefined : `Score ${job.score} of 10`}
          className="w-5 font-medium tabular-nums"
        >
          {job.score ?? ''}
        </Text>
        <View className="min-w-0 flex-1 gap-0.5 desktop:flex-row desktop:items-center desktop:gap-6">
          <Text variant="caption" numberOfLines={3} className="font-medium desktop:flex-1">
            {job.title}
          </Text>
          <View className="flex-row items-center gap-2 desktop:w-80 desktop:justify-end">
            <Text variant="caption" tone="muted" numberOfLines={1} className="min-w-0 shrink">
              {job.company} · {job.place}
            </Text>
            {mark ? (
              <Text
                variant="caption"
                tone={mark === 'New' ? 'default' : 'subtle'}
                className="shrink-0"
              >
                {mark}
              </Text>
            ) : null}
          </View>
        </View>
        <Text
          variant="caption"
          tone={recommendation === 'Apply' ? 'default' : 'muted'}
          className="w-16 text-right"
        >
          {recommendation}
        </Text>
      </ListLink>
    </Link>
  );
}

/** The "Private" mark: kept off the public page and out of the public chat. */
export function PrivateMark() {
  return (
    <View className="shrink-0 flex-row items-center gap-1">
      <Icon name="lock" className="text-fg-subtle" />
      <Text variant="caption" tone="subtle">
        Private
      </Text>
    </View>
  );
}

/** The heading of a part of a detail screen, such as "Strengths". */
export function SectionTitle({ children }: { readonly children: string }) {
  return (
    <Text role="heading" aria-level={2} variant="caption" tone="muted" className="font-medium">
      {children}
    </Text>
  );
}

/** An empty or missing state: what is true, why, and what to do next. */
export function EmptyState({
  title,
  body,
  action,
}: {
  readonly title: string;
  readonly body: string;
  readonly action?: ReactNode;
}) {
  return (
    <View className="items-center gap-2 px-6 py-16">
      <Text variant="label" className="text-center text-balance">
        {title}
      </Text>
      <Text variant="caption" tone="muted" className="max-w-sm text-center text-pretty">
        {body}
      </Text>
      {action ? <View className="pt-2">{action}</View> : null}
    </View>
  );
}
