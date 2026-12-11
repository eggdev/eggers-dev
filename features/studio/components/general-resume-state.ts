import { factRecord, projectRecord, roleRecord } from '@repo/bank/contract/bank';
import { useCredentials, useTechnologies } from '@repo/bank/ui/use-bank';
import { generalResumeId } from '@repo/jobs/contract/resume';
import {
  publicResumeSectionsOf,
  publicResumeSourcesOf,
} from '@repo/jobs/contract/resume-publication';
import { useResume } from '@repo/jobs/ui/use-jobs';
import { useProfile } from '@repo/profile/ui/use-profile';
import { useRecords } from '@repo/sync/ui/sync-provider';

/** The editor and the public link both follow changes to the public sources in the object pool. */
export function useGeneralResume() {
  const resume = useResume(generalResumeId);
  const sources = publicResumeSourcesOf(
    {
      roles: useRecords(roleRecord),
      projects: useRecords(projectRecord),
      facts: useRecords(factRecord),
      technologies: useTechnologies(),
      ...useCredentials(),
    },
    useProfile(),
  );
  return { resume, sources, downloadable: publicResumeSectionsOf(resume, sources) !== null };
}

export function generalResumeStatus({
  resume,
  sources,
  downloadable,
}: ReturnType<typeof useGeneralResume>): string {
  switch (resume?.state) {
    case 'writing': {
      return 'Writing…';
    }
    case 'failed': {
      return 'Failed';
    }
    case 'ready': {
      if (downloadable) {
        return 'Ready — downloadable at /resume.pdf';
      }
      return sources.profile?.name
        ? 'No current public lines to download.'
        : 'Add your profile name to make the PDF public.';
    }
    default: {
      return 'Not written yet';
    }
  }
}
