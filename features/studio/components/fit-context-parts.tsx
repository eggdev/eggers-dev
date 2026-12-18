import { Text } from '@repo/design-system/ui/text';
import type { Fit } from '@repo/jobs/contract/jobs';
import { View } from 'react-native';

/**
 * Displays the posting-grounded problem the company is hiring this role to
 * solve and summarized company board hiring context on rated deep fits.
 */
export function FitContext({ fit }: { readonly fit: Fit }) {
  const roleProblem = (fit.roleProblem ?? '').trim();
  const hiringContext = (fit.hiringContext ?? '').trim();
  if (!roleProblem && !hiringContext) {
    return null;
  }
  return (
    <View className="gap-3 rounded-surface border border-line bg-surface-raised p-4">
      {roleProblem ? (
        <View className="gap-1">
          <Text variant="caption" className="font-semibold">
            What this role solves
          </Text>
          <Text variant="caption" tone="muted" className="text-pretty">
            {roleProblem}
          </Text>
        </View>
      ) : null}
      {hiringContext ? (
        <View className="gap-1">
          <Text variant="caption" className="font-semibold">
            Company hiring context
          </Text>
          <Text variant="caption" tone="muted" className="text-pretty">
            {hiringContext}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
