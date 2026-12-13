import { fitProblemText } from '@features/studio/components/fit-parts';
import { SectionTitle } from '@features/studio/components/parts';
import { ResumeEditor } from '@features/studio/components/resume-editor';
import { SameCompanyNote } from '@features/studio/components/resume-parts';
import { useBudgetUsedUp } from '@features/studio/components/studio-source';
import { useBank, useBankVersion, useCredentials, useTechnologies } from '@repo/bank/ui/use-bank';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { hasPromptAlerts } from '@repo/jobs/contract/prompt-guard';
import { resumeRecord, writeResume } from '@repo/jobs/contract/resume';
import type { Resume } from '@repo/jobs/contract/resume';
import { useFit, useJobs, useModelConnected, useResume } from '@repo/jobs/ui/use-jobs';
import { useProfile } from '@repo/profile/ui/use-profile';
import { usePendingCommand, useRecords } from '@repo/sync/ui/sync-provider';
import { View } from 'react-native';

/** What the resume is doing now, above it: writing, stopped, failed or blocked. */
function ResumeStatus({
  resume,
  rated,
  connected,
  flagged,
}: {
  readonly resume: Resume | undefined;
  readonly rated: boolean;
  readonly connected: boolean;
  readonly flagged: boolean;
}) {
  const budgetUsedUp = useBudgetUsedUp();
  const kept = (resume?.lines.length ?? 0) > 0;
  if (!connected) {
    return (
      <Text variant="caption" tone="muted">
        Resumes need the studio model, which is not connected.
      </Text>
    );
  }
  if (resume?.state === 'writing') {
    return (
      <Text role="status" variant="caption">
        {`Writing your resume…${kept ? ' The last one stays below until the new one is ready.' : ''} If nothing changes within five minutes, write it again.`}
      </Text>
    );
  }
  if (resume?.state === 'failed' && resume.problem !== '') {
    const problemCopy =
      flagged && resume.problem === 'refused'
        ? 'Automatic resume generation is blocked because this listing raised a prompt-injection alert.'
        : fitProblemText(resume.problem, budgetUsedUp);
    return (
      <Text role="alert" variant="caption" tone="danger">
        {`The studio could not write this resume. ${problemCopy}${kept ? ' The last resume stays below.' : ''}`}
      </Text>
    );
  }
  if (flagged && rated && !resume) {
    return (
      <Text variant="caption" tone="danger">
        Auto-resume is disabled for this flagged listing. Choose “Write resume around it” to draft a
        factual resume while stripping the prompt trap and blocking requested keywords.
      </Text>
    );
  }
  if (!rated && !kept) {
    return (
      <Text variant="caption" tone="muted">
        {flagged
          ? 'Rate this job first. Auto-resume stays disabled for flagged listings.'
          : 'Rate this job before writing a resume. Saving a rated job writes its resume by itself.'}
      </Text>
    );
  }
  return null;
}

/** The resume section of the job screen: its state, the button to write it, and the resume. */
export function ResumeScreen({ id }: { readonly id: string }) {
  const resume = useResume(id);
  const fit = useFit(id);
  const jobs = useJobs();
  const resumes = useRecords(resumeRecord);
  const connected = useModelConnected() !== false;
  const write = usePendingCommand(writeResume);
  const rated = fit?.state === 'rated';
  const job = jobs.find((item) => item.id === id);
  const flagged = job ? hasPromptAlerts(job) : false;
  let buttonLabel = 'Write resume';
  if (flagged) {
    buttonLabel = resume ? 'Write resume around it again' : 'Write resume around it';
  } else if (resume) {
    buttonLabel = 'Write resume again';
  }
  const sources = {
    tree: useBank(),
    technologies: useTechnologies(),
    profile: useProfile(),
    credentials: useCredentials(),
  };
  const bankVersion = useBankVersion({ technologies: true });
  return (
    <View className="gap-4 border-t border-line pt-6" aria-label="Resume">
      <SectionTitle>Resume</SectionTitle>
      <ResumeStatus resume={resume} rated={rated} connected={connected} flagged={flagged} />
      {job ? <SameCompanyNote job={job} jobs={jobs} resumes={resumes} /> : null}
      {connected && rated ? (
        <Button
          size="small"
          className="self-start"
          disabled={write.pending}
          onPress={() => write.run(flagged ? { id, allowFlagged: true } : { id })}
        >
          {buttonLabel}
        </Button>
      ) : null}
      {write.refused ? (
        <Text role="alert" tone="danger" variant="caption">
          {write.refused.reason}
        </Text>
      ) : null}
      {job && resume && resume.lines.length > 0 ? (
        <ResumeEditor
          resume={resume}
          sources={sources}
          bankVersion={bankVersion}
          target={{ job, fit }}
        />
      ) : null}
    </View>
  );
}
