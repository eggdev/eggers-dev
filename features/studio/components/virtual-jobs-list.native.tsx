import { JobListRow } from '@features/studio/components/job-parts';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import type { ReactElement } from 'react';
import { useCallback } from 'react';
import { FlatList } from 'react-native';

/**
 * Native virtualized Jobs list backed by `FlatList`, replacing the outer
 * `ScrollView` so large job lists window cleanly with zero nested scrollviews.
 */
export function VirtualJobsList({
  header,
  empty,
  ariaLabel,
  jobs,
  fits,
  now,
}: {
  readonly scrollKey: string;
  readonly header: ReactElement | null;
  readonly empty: ReactElement | null;
  readonly ariaLabel: string;
  readonly jobs: ReadonlyArray<Job>;
  readonly fits: ReadonlyMap<string, Fit>;
  readonly now: number;
}) {
  const renderItem = useCallback(
    ({ item }: { readonly item: Job }) => (
      <JobListRow job={item} fit={fits.get(item.id)} now={now} />
    ),
    [fits, now],
  );
  return (
    <FlatList
      data={jobs}
      keyExtractor={(job) => job.id}
      renderItem={renderItem}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      aria-label={jobs.length > 0 ? ariaLabel : undefined}
      className="flex-1"
      contentContainerClassName="pb-8"
      keyboardShouldPersistTaps="handled"
      initialNumToRender={20}
      maxToRenderPerBatch={15}
      windowSize={5}
      removeClippedSubviews
    />
  );
}
