import { externalLink } from '@features/studio/components/parts';
import { useStudioRouter, webAddressOf } from '@features/studio/components/studio-router';
import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import {
  applyArtifactLabels,
  buildMailtoHref,
  checkCompanyApply,
  effectiveApplyGuide,
} from '@repo/jobs/contract/apply-guide';
import type { ApplyChannel, ApplyGuide } from '@repo/jobs/contract/apply-guide';
import type { Job } from '@repo/jobs/contract/jobs';
import { useCompanyApplyGuide } from '@repo/jobs/ui/use-jobs';
import { useCommand } from '@repo/sync/ui/sync-provider';
import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';

const channelHeading: Record<ApplyChannel, string> = {
  email: 'Apply by email',
  form: 'Apply via custom form',
  custom: 'Custom application instructions',
  ats: 'How to apply',
};

function uncheckedNote(guide: ApplyGuide): string {
  if (!guide.lastCheckedAt) {
    return 'Careers page not checked yet for alternate apply instructions.';
  }
  return guide.lastProblem
    ? `Careers check: ${guide.lastProblem}`
    : 'No alternate apply instructions found on the company careers page.';
}

function ApplyGuideActions({
  guide,
  mailtoHref,
  requested,
  onRefresh,
}: {
  readonly guide: ApplyGuide;
  readonly mailtoHref: string | undefined;
  readonly requested: boolean;
  readonly onRefresh: () => void;
}) {
  const { ExternalLink } = useStudioRouter();
  const [copied, setCopied] = useState('');
  const sourceHref = guide.source === 'careers-page' ? webAddressOf(guide.sourceUrl) : undefined;
  const formHref = guide.channel === 'form' ? webAddressOf(guide.externalUrl) : undefined;
  const copyEmail = async () => {
    if (Platform.OS !== 'web' || !guide.email) {
      return;
    }
    try {
      await navigator.clipboard.writeText(guide.email);
      setCopied('Email copied.');
    } catch {
      setCopied('Select the email address to copy it.');
    }
  };
  const openMailto = async () => {
    if (!mailtoHref) {
      return;
    }
    try {
      await Linking.openURL(mailtoHref);
    } catch {
      setCopied('Could not open email app.');
    }
  };
  return (
    <View className="flex-row flex-wrap items-center gap-3">
      {mailtoHref ? (
        <Button
          size="compact"
          onPress={() => {
            openMailto();
          }}
        >
          Draft email
        </Button>
      ) : null}
      {guide.email && Platform.OS === 'web' ? (
        <Button
          size="compact"
          onPress={() => {
            copyEmail();
          }}
        >
          Copy email
        </Button>
      ) : null}
      {formHref ? (
        <ExternalLink href={formHref} className={externalLink}>
          Open application form
          <Icon name="arrow-up-right" className="text-fg-muted" />
        </ExternalLink>
      ) : null}
      {sourceHref ? (
        <ExternalLink href={sourceHref} className={externalLink}>
          Open careers page
          <Icon name="arrow-up-right" className="text-fg-muted" />
        </ExternalLink>
      ) : null}
      <Button size="compact" onPress={onRefresh}>
        {requested ? 'Checking…' : 'Recheck careers page'}
      </Button>
      {copied ? (
        <Text role="status" variant="caption" tone="muted">
          {copied}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * Per-company + per-posting application instructions card shown right under the
 * job's Stage/Apply controls when alternate instructions exist, or as a quiet
 * check row inside the Application section otherwise (avoiding noise and layout
 * shift above Fit/Resume on standard ATS listings).
 */
export function JobApplyGuideCard({
  job,
  track,
  mode = 'instructions',
}: {
  readonly job: Job;
  readonly track: (transactionId: string) => void;
  readonly mode?: 'instructions' | 'check';
}) {
  const cached = useCompanyApplyGuide(job.company);
  const check = useCommand(checkCompanyApply);
  const [requested, setRequested] = useState(false);
  const company = job.company.trim();
  if (!company) {
    return null;
  }
  const guide = effectiveApplyGuide(company, job.posting, job.url, cached);
  const hasInstructions =
    guide.channel !== 'ats' || guide.artifacts.length > 0 || guide.snippet !== '';
  const refresh = () => {
    setRequested(true);
    track(
      check({
        company,
        ...(job.url ? { jobUrl: job.url } : {}),
        force: true,
      }),
    );
  };
  if (mode === 'check') {
    if (hasInstructions) {
      return null;
    }
    const checkLabel = guide.lastCheckedAt ? 'Recheck careers page' : 'Check careers page';
    return (
      <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
        <Text variant="caption" tone="muted" className="text-pretty">
          {uncheckedNote(guide)}
        </Text>
        <Button size="compact" onPress={refresh}>
          {requested ? 'Checking…' : checkLabel}
        </Button>
      </View>
    );
  }
  if (!hasInstructions) {
    return null;
  }
  const mailtoHref = buildMailtoHref(guide, job.title);
  const subjectText = guide.subjectHint ? ` · Subject: ${guide.subjectHint}` : '';
  return (
    <View
      aria-label="How to apply"
      className="gap-3 rounded-surface border border-line bg-surface-raised p-4"
    >
      <View className="gap-1">
        <View className="flex-row flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <Text variant="label" className="font-semibold">
            {channelHeading[guide.channel]}
          </Text>
          {guide.overridesAts ? (
            <Text variant="caption" tone="muted">
              Overrides ATS link
            </Text>
          ) : null}
          <Text variant="caption" tone="muted">
            {guide.source === 'careers-page' ? 'From company careers page' : 'From this posting'}
          </Text>
        </View>
        {guide.email ? (
          <Text variant="caption" selectable className="text-pretty">
            {`Send to ${guide.email}${subjectText}`}
          </Text>
        ) : null}
        {guide.artifacts.length > 0 ? (
          <Text variant="caption" tone="muted" className="text-pretty">
            {`Include: ${guide.artifacts.map((item) => applyArtifactLabels[item]).join(' · ')}`}
          </Text>
        ) : null}
      </View>
      {guide.snippet ? (
        <Text variant="caption" selectable tone="muted" className="text-pretty whitespace-pre-line">
          {guide.snippet}
        </Text>
      ) : null}
      <ApplyGuideActions
        guide={guide}
        mailtoHref={mailtoHref}
        requested={requested}
        onRefresh={refresh}
      />
    </View>
  );
}
