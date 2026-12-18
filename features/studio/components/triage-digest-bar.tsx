import { externalLink } from '@features/studio/components/parts';
import { useStudioRouter, webAddressOf } from '@features/studio/components/studio-router';
import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import { boardOf, postingUrlOf } from '@repo/jobs/contract/boards';
import { addJob } from '@repo/jobs/contract/jobs';
import type { ClosestRejected } from '@repo/jobs/contract/triage-digest';
import { useTriageDigest } from '@repo/jobs/ui/use-jobs';
import { usePendingCommand } from '@repo/sync/ui/sync-provider';
import { useState } from 'react';
import { View } from 'react-native';

function PromoteButton({ item }: { readonly item: ClosestRejected }) {
  const { ExternalLink } = useStudioRouter();
  const { run, pending, refused } = usePendingCommand(addJob);
  const href = webAddressOf(item.url);

  const promote = () => {
    const parsed = href ? boardOf(href) : undefined;
    const readUrl = parsed && parsed.postingId !== '' ? postingUrlOf(parsed, parsed.postingId) : '';
    const read = readUrl !== '';
    run({
      read,
      company: item.company,
      title: item.title,
      place: '',
      url: readUrl || href || '',
      ...(read ? { readUrl, matchByName: true } : {}),
      screenedKey: item.postingKey,
      posting: '',
    });
  };

  return (
    <View className="flex-row flex-wrap items-center gap-2">
      {href ? (
        <ExternalLink href={href} className={externalLink}>
          Open posting
          <Icon name="arrow-up-right" className="text-fg-muted" />
        </ExternalLink>
      ) : null}
      <Button size="compact" disabled={pending} aria-busy={pending || undefined} onPress={promote}>
        {pending ? 'Adding…' : 'Add to Jobs'}
      </Button>
      {refused ? (
        <Text role="alert" variant="caption" tone="danger">
          {refused.reason}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Compact rolling 24-hour rapid-triage digest showing kept vs filtered counts
 * and allowing one-click promotion of clean near-miss roles.
 */
export function TriageDigestBar() {
  const digest = useTriageDigest();
  const [expanded, setExpanded] = useState(false);
  if (!digest || digest.screenedCount === 0) {
    return null;
  }
  const hasNearMisses = digest.closestRejected.length > 0;
  return (
    <View className="mx-4 mt-3 gap-2 rounded-surface border border-line bg-surface-raised p-3 desktop:mx-5">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text variant="caption" tone="muted" className="text-pretty tabular-nums">
          {`Last ${String(digest.windowHours)}h triage: ${String(digest.screenedCount)} screened · ${String(digest.keptCount)} kept · ${String(digest.rejectedCount)} filtered · ${String(digest.spamCount)} blocked spam`}
        </Text>
        {hasNearMisses ? (
          <Button
            size="compact"
            variant="quiet"
            aria-expanded={expanded}
            onPress={() => setExpanded((open) => !open)}
          >
            {expanded
              ? 'Hide near-misses'
              : `Review ${String(digest.closestRejected.length)} closest filtered`}
          </Button>
        ) : null}
      </View>
      {expanded && hasNearMisses ? (
        <View
          role="list"
          aria-label="Closest filtered postings"
          className="gap-2 border-t border-line pt-2"
        >
          {digest.closestRejected.map((item) => (
            <View
              key={item.postingKey}
              role="listitem"
              className="flex-row flex-wrap items-center justify-between gap-2 border-b border-line pb-2 last:border-b-0 last:pb-0"
            >
              <View className="min-w-0 flex-1 gap-0.5">
                <Text variant="caption" className="font-medium text-pretty">
                  {item.title}
                </Text>
                <Text variant="caption" tone="muted" className="tabular-nums">
                  {`${item.company || 'Unknown company'} · Quick score ${String(item.score)}/10 (${String(item.confidence)}% match)`}
                </Text>
              </View>
              <PromoteButton item={item} />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
