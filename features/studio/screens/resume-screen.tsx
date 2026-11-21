import { AgentFooter } from '@features/studio/components/agent-footer';
import { EmptyState, detailColumn } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { useStudio } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import { useState } from 'react';
import { View } from 'react-native';

/** How long "Copied" shows after a copy, in milliseconds. */
const copiedFor = 1500;

/**
 * The resume for one job. Each line says how many facts are behind it, and
 * every line comes from the bank. "Copy text" is the one primary action.
 */
export function ResumeScreen({ id }: { readonly id: string }) {
  const studio = useStudio();
  const { PlaceScreen } = useStudioRouter();
  const [copied, setCopied] = useState(false);
  const job = studio.jobs.find((item) => item.id === id);
  if (!job || job.score === null) {
    return (
      <PlaceScreen
        title="Resume"
        back={{ label: 'Jobs', href: studioPaths.jobs }}
        scrollKey="resume-missing"
        footer={<AgentFooter placeholder="Ask about your jobs…" />}
      >
        <EmptyState
          title="No resume for this job yet"
          body="The studio writes a resume once it has rated the job. Open the job from Jobs to see its rating."
        />
      </PlaceScreen>
    );
  }
  const { profile } = studio;
  const blocks = studio.resumeOf(job);
  const contact = [profile.Email, profile.Phone, profile.Place].filter(Boolean).join(' · ');
  const text = [
    profile.Name,
    contact,
    profile.Headline,
    ...blocks.flatMap((block) => [
      '',
      `${block.employer}, ${block.title}, ${block.dates}`,
      ...block.lines.map((line) => `- ${line.text}`),
    ]),
  ].join('\n');
  const copy = async () => {
    await globalThis.navigator?.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), copiedFor);
  };
  return (
    <PlaceScreen
      title="Resume"
      back={{ label: job.title, href: studioPaths.job(job.id) }}
      scrollKey={`resume-${job.id}`}
      contentClassName={detailColumn}
      action={
        <Button variant="primary" size="compact" onPress={copy}>
          <Icon name={copied ? 'check' : 'copy'} className="text-on-accent" />
          <Text variant="caption" className="font-medium">
            {copied ? 'Copied' : 'Copy text'}
          </Text>
        </Button>
      }
      footer={<AgentFooter placeholder="Ask the studio to change this resume…" />}
    >
      <Text variant="caption" tone="muted" className="text-pretty">
        Written for {job.title} at {job.company}. Every line comes from your knowledge bank.
      </Text>
      <View className="gap-6 rounded-surface border border-line bg-surface-raised p-5 desktop:p-8">
        <View className="gap-1">
          <Text variant="title">{profile.Name}</Text>
          <Text variant="caption" tone="muted">
            {contact}
          </Text>
          <Text variant="label" className="pt-2 font-normal text-pretty">
            {profile.Headline}
          </Text>
        </View>
        {blocks.map((block) => (
          <View key={block.employer} className="gap-3 border-t border-line pt-5">
            <View className="gap-0.5">
              <Text variant="label">{block.employer}</Text>
              <Text variant="caption" tone="muted" className="text-pretty">
                {block.title}, {block.dates}
              </Text>
            </View>
            <View role="list" className="gap-3">
              {block.lines.map((line) => (
                <View key={line.text} role="listitem" className="flex-row gap-3">
                  <Text variant="label" tone="subtle" aria-hidden>
                    –
                  </Text>
                  <View className="min-w-0 flex-1 gap-1">
                    <Text variant="label" className="font-normal text-pretty">
                      {line.text}
                    </Text>
                    <Text variant="caption" tone="subtle" className="tabular-nums">
                      From {line.facts} facts
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        ))}
      </View>
    </PlaceScreen>
  );
}
