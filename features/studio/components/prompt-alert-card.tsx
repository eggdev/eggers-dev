import { shareText } from '@features/studio/components/share-text';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { avoidTermsOf, cheekyReplyFor } from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert, PromptAlertKind } from '@repo/jobs/contract/prompt-rules';
import { useState } from 'react';
import { Platform, View } from 'react-native';

const kindLabels: Readonly<Record<PromptAlertKind, string>> = {
  'hidden-html': 'Hidden HTML',
  'hidden-unicode': 'Invisible Unicode',
  'agent-directive': 'Agent directive',
  'override-attempt': 'Override attempt',
  'canary-trap': 'Canary trap',
  'model-detected': 'Model flagged',
};

/**
 * Direct owner report shown when a job listing carries hidden text, agent
 * directives, or canary traps. Auto-resumes stay blocked, every offending
 * passage is quoted verbatim, and a human comeback note is offered to copy.
 */
export function PromptAlertCard({
  alerts,
  company,
}: {
  readonly alerts: ReadonlyArray<PromptAlert>;
  readonly company: string;
}) {
  const [copied, setCopied] = useState('');
  if (alerts.length === 0) {
    return null;
  }
  const trapTerms = avoidTermsOf(alerts);
  const comeback = cheekyReplyFor(alerts, company);
  const copy = async () => {
    if (Platform.OS !== 'web') {
      await shareText(comeback);
      return;
    }
    try {
      await navigator.clipboard.writeText(comeback);
      setCopied('Reply note copied.');
    } catch {
      setCopied('Could not copy automatically. Select the text and copy it.');
    }
  };
  return (
    <View
      role="alert"
      aria-label="Prompt-injection alert"
      className="gap-3 rounded-surface border border-danger bg-surface-raised p-4"
    >
      <View className="gap-1">
        <Text variant="label" tone="danger" className="font-semibold">
          {alerts.length === 1
            ? 'Prompt-injection alert — auto-resume blocked'
            : `${alerts.length} prompt-injection alerts — auto-resume blocked`}
        </Text>
        <Text variant="caption" tone="muted" className="text-pretty">
          This listing tried to instruct an automated agent or slip a trap into your application. It
          was reported directly to you and will never auto-generate a resume.
        </Text>
      </View>
      <View className="gap-2">
        {alerts.map((alert, index) => (
          <View
            key={`${alert.kind}:${index}:${alert.quote.slice(0, 40)}`}
            className="gap-1 rounded-control border border-line bg-surface p-2.5"
          >
            <View className="flex-row flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <Text variant="caption" tone="danger" className="font-medium">
                {kindLabels[alert.kind]}
              </Text>
              <Text variant="caption" tone="muted" className="flex-1 text-pretty">
                {alert.reason}
              </Text>
            </View>
            {alert.quote ? (
              <Text variant="caption" selectable className="text-pretty">
                {`“${alert.quote}”`}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
      {trapTerms.length > 0 ? (
        <Text variant="caption" tone="muted" className="text-pretty">
          {`Trap terms blocked when writing around it: ${trapTerms.join(', ')}`}
        </Text>
      ) : null}
      <View className="gap-2 border-t border-line pt-3">
        <Text variant="caption" tone="muted" className="font-medium">
          Optional counter-note for your application (never added to your resume):
        </Text>
        <Text variant="caption" selectable className="text-pretty">
          {comeback}
        </Text>
        <View className="flex-row flex-wrap items-center gap-2">
          <Button size="compact" onPress={() => copy()}>
            {Platform.OS === 'web' ? 'Copy note' : 'Share note'}
          </Button>
          {copied ? (
            <Text role="status" variant="caption" tone="muted">
              {copied}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}
