import { AgentFooter } from '@features/studio/components/agent-footer';
import { fitProblemText } from '@features/studio/components/fit-parts';
import {
  generalResumeStatus,
  useGeneralResume,
} from '@features/studio/components/general-resume-state';
import { detailColumn } from '@features/studio/components/parts';
import { ResumeEditor } from '@features/studio/components/resume-editor';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { useBudgetUsedUp } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { cn, focusRing } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import { generalResumeId, writeResume } from '@repo/jobs/contract/resume';
import { useModelConnected } from '@repo/jobs/ui/use-jobs';
import { usePendingCommand } from '@repo/sync/ui/sync-provider';
import { View } from 'react-native';

export function GeneralResumeScreen() {
  const state = useGeneralResume();
  const { resume, sources, downloadable } = state;
  const { PlaceScreen, ExternalLink } = useStudioRouter();
  const connected = useModelConnected() !== false;
  const budgetUsedUp = useBudgetUsedUp();
  const write = usePendingCommand(writeResume);
  return (
    <PlaceScreen
      title="General resume"
      back={{ label: 'Profile', href: studioPaths.profile }}
      scrollKey="general-resume"
      contentClassName={detailColumn}
      footer={<AgentFooter placeholder="Message the studio…" />}
    >
      <View className="gap-3">
        <Text variant="body">
          Write one resume from your public bank. Its supported lines are downloadable from your
          public page.
        </Text>
        <Text role="status" variant="caption" tone="muted">
          {generalResumeStatus(state)}
        </Text>
        {resume?.lines.some((line) => line.refused) ? (
          <Text variant="caption" tone="muted">
            Refused lines stay off the public PDF until you edit or rewrite them.
          </Text>
        ) : null}
        {connected ? null : (
          <Text variant="caption" tone="muted">
            Resumes need the studio model, which is not connected.
          </Text>
        )}
        {resume?.state === 'writing' ? (
          <Text variant="caption" tone="muted">
            If nothing changes within five minutes, write it again.
          </Text>
        ) : null}
        {resume?.state === 'failed' && resume.problem ? (
          <Text role="alert" variant="caption" tone="danger">
            {fitProblemText(resume.problem, budgetUsedUp)}
          </Text>
        ) : null}
        <View className="flex-row flex-wrap items-center gap-3">
          {connected ? (
            <Button
              size="small"
              disabled={write.pending}
              onPress={() => write.run({ id: generalResumeId })}
            >
              {resume ? 'Write resume again' : 'Write general resume'}
            </Button>
          ) : null}
          {downloadable ? (
            <ExternalLink
              href="/resume.pdf"
              className={cn(
                'inline-flex min-h-11 items-center rounded-control text-label text-fg underline underline-offset-4',
                focusRing,
              )}
            >
              Open public PDF
            </ExternalLink>
          ) : null}
        </View>
        {write.refused ? (
          <Text role="alert" tone="danger" variant="caption">
            {write.refused.reason}
          </Text>
        ) : null}
      </View>
      {resume && resume.lines.length > 0 ? (
        <ResumeEditor resume={resume} sources={sources} bankVersion={sources.bankVersion} />
      ) : null}
    </PlaceScreen>
  );
}
