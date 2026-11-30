import type { StudioMessage } from '@repo/chat/contract/chat';
import { studioChatLimits } from '@repo/chat/contract/chat';
import type { Fit, Job } from '@repo/jobs/contract/jobs';

/** The jobs as the Home chat reads them: what the model may know of them. */

/** The jobs, the newest first. */
const newestFirst = (jobs: ReadonlyArray<Job>) =>
  jobs.toSorted((a, b) => b.foundAt.localeCompare(a.foundAt));

/** The newest jobs for the model, with their score, or -1 for a job with no rating. */
export function jobsOf(
  jobs: ReadonlyArray<Job>,
  fits: ReadonlyMap<string, Fit>,
): StudioMessage['jobs'] {
  return newestFirst(jobs)
    .slice(0, studioChatLimits.jobs)
    .map((job) => {
      const fit = fits.get(job.id);
      return {
        title: job.title.slice(0, 300),
        company: job.company.slice(0, 200),
        stage: job.stage,
        score: fit?.state === 'rated' ? fit.score : -1,
      };
    });
}
