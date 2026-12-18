import type { StudioMessage } from '@repo/chat/contract/chat';
import { studioChatLimits } from '@repo/chat/contract/chat';
import { boardOf, isWebAddress, providerNames } from '@repo/jobs/contract/boards';
import { hasHiddenHtmlMarkup } from '@repo/jobs/contract/html-scan';
import { jobsLimits } from '@repo/jobs/contract/jobs';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import {
  allAvoidTermsOf,
  mergePromptAlerts,
  scanListingForInjections,
  scrubListingWithAlerts,
  unboundedJobFitAlerts,
} from '@repo/jobs/contract/prompt-guard';
import { isCleanFitText } from '@repo/jobs/contract/prompt-rules';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import type { TriageDigest } from '@repo/jobs/contract/triage-digest';

/**
 * The jobs as the Home chat reads and adds them: what the model may know of
 * them, the replies of "Show new jobs", and a pasted link or posting.
 */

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
      const alerts = unboundedJobFitAlerts(job, fit);
      const clean = alerts.length > 0 ? scrubListingWithAlerts(job, alerts) : job;
      return {
        title: clean.title.slice(0, 300),
        company: clean.company.slice(0, 200),
        stage: job.stage,
        score: fit?.state === 'rated' ? fit.score : -1,
      };
    });
}

/** A line about one job: its title, its company and its fit. */
function jobLine(job: Job, fit: Fit | undefined): string {
  const alerts = unboundedJobFitAlerts(job, fit);
  const display = alerts.length > 0 ? scrubListingWithAlerts(job, alerts) : job;
  const name = `${display.title.trim() || 'Untitled'} at ${display.company.trim() || 'an unnamed company'}`;
  if (fit?.state === 'rated') {
    return `${name}: fit ${fit.score} of 10, ${fit.recommendation || 'no advice'}`;
  }
  return `${name}: ${fit?.state === 'rating' ? 'being rated' : 'not rated'}`;
}

/** How many new jobs "Show new jobs" lists. */
const newJobsShown = 5;

/** The newest jobs at Found, with their fit and any 24h triage pulse, as the reply of "Show new jobs". */
export function newJobsReply(
  jobs: ReadonlyArray<Job>,
  fits: ReadonlyMap<string, Fit>,
  digest?: TriageDigest,
): { readonly text: string; readonly points?: ReadonlyArray<string> } {
  const pulse =
    digest && digest.screenedCount > 0
      ? `Last ${String(digest.windowHours)}h triage: ${String(digest.screenedCount)} screened · ${String(digest.keptCount)} kept · ${String(digest.rejectedCount)} filtered · ${String(digest.spamCount)} blocked spam.`
      : undefined;
  const found = newestFirst(jobs.filter((job) => job.stage === 'Found'));
  if (found.length === 0) {
    return {
      text: 'You have no new jobs. Watch companies in Jobs, or pick "Add a job".',
      ...(pulse ? { points: [pulse] } : {}),
    };
  }
  const shown = found.slice(0, newJobsShown);
  const more = found.length - shown.length;
  return {
    text: `Your ${shown.length === 1 ? 'newest job' : `${shown.length} newest jobs`} at Found${more > 0 ? `, of ${found.length}. The rest are in Jobs.` : '.'}`,
    points: [...shown.map((job) => jobLine(job, fits.get(job.id))), ...(pulse ? [pulse] : [])],
  };
}

/** The most characters of a title that the chat takes from a pasted posting. */
const titleLength = 80;

/**
 * The title of a pasted posting: its first line, cut at its first sentence or
 * at a word near 80 characters. A one-line field drops the line breaks of a
 * paste, so the first line can be the whole posting.
 */
function titleOf(text: string): string {
  const first = (text.split('\n').find((line) => line.trim() !== '') ?? '').trim();
  const sentence = /^(.+?[.!?])(?:\s|$)/u.exec(first)?.[1] ?? first;
  if (sentence.length <= titleLength) {
    return sentence;
  }
  const cut = sentence.slice(0, titleLength);
  return cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : titleLength).trim();
}

/** A pasted posting as a job: the title from its start, and the whole text as the posting. */
export function postingJob(text: string, link: string) {
  return {
    url: link,
    read: false,
    company: '',
    title: titleOf(text).slice(0, jobsLimits.title),
    place: '',
    posting: text.trim().slice(0, jobsLimits.posting),
  };
}

/**
 * What one pasted link is: a posting on a board that the studio reads, a job
 * the list holds already, a web address that the studio cannot read, or not
 * a link at all.
 */
export function linkOf(
  text: string,
  jobs: ReadonlyArray<Job>,
):
  | { readonly kind: 'board'; readonly url: string; readonly provider: string }
  | { readonly kind: 'held' }
  | { readonly kind: 'web'; readonly link: string }
  | null {
  const link = text.trim();
  if (link === '' || /\s/u.test(link)) {
    return null;
  }
  const board = boardOf(link);
  if (board && board.postingId !== '') {
    const url = `https://${link.replace(/^https?:\/\//iu, '')}`;
    return jobs.some((job) => job.url === url || job.url === link)
      ? { kind: 'held' }
      : { kind: 'board', url, provider: providerNames[board.provider] };
  }
  return isWebAddress(link) ? { kind: 'web', link } : null;
}

/** The words of a text, in lower case. */
const wordsIn = (text: string) => ` ${text.toLowerCase().replaceAll(/[^\p{L}\p{N}]+/gu, ' ')} `;

function cleanFitSummaryText(
  summary: string,
  alerts: ReadonlyArray<PromptAlert>,
  avoidTerms: ReadonlyArray<string>,
): string {
  const base =
    alerts.length > 0
      ? scrubListingWithAlerts({ title: '', company: '', posting: summary }, alerts).posting
      : summary;
  return base
    .split(/(?<=[.!?])\s+/u)
    .filter((seg) => seg.length > 0 && isCleanFitText(seg, avoidTerms))
    .join(' ')
    .trim();
}

/** A fit as one text for the model: the score, the advice, the summary, the hard stops, the strengths and the gaps. */
function fitText(fit: Fit | undefined, alerts: ReadonlyArray<PromptAlert>): string {
  if (fit?.state !== 'rated') {
    return fit?.state === 'rating' ? 'Being rated.' : 'Not rated.';
  }
  const avoidTerms = allAvoidTermsOf(alerts);
  const summary = cleanFitSummaryText(fit.summary, alerts, avoidTerms);
  const stops = (fit.stops ?? []).filter((stop) => isCleanFitText(stop.text, avoidTerms));
  const strengths = fit.strengths.filter((strength) => isCleanFitText(strength.text, avoidTerms));
  const gaps = fit.gaps.filter((gap) => isCleanFitText(gap, avoidTerms));
  return [
    `Fit ${fit.score} of 10, ${fit.recommendation || 'no advice'}.${summary ? ` ${summary}` : ''}`,
    ...stops.map((stop) => `Hard stop: ${stop.text}`),
    ...(fit.grade ? [`Qualifications grade ${fit.grade}.`] : []),
    ...strengths.map((strength) => `Strength: ${strength.text}`),
    ...gaps.map((gap) => `Gap: ${gap}`),
  ]
    .join(' ')
    .slice(0, 4000);
}

/**
 * The whole stored detail of each job that a message names, by the whole
 * words of its title or its company: its place, its link, its posting and
 * its fit. At most the few that one message may carry.
 */
export function detailsOf(
  message: string,
  jobs: ReadonlyArray<Job>,
  fits: ReadonlyMap<string, Fit>,
): StudioMessage['details'] {
  const said = wordsIn(message);
  const names = (value: string) => {
    const words = wordsIn(value).trim();
    return words.length >= 3 && said.includes(` ${words} `);
  };
  return newestFirst(jobs)
    .filter((job) => names(job.title) || names(job.company))
    .slice(0, studioChatLimits.details)
    .map((job) => {
      const fit = fits.get(job.id);
      const alerts = unboundedJobFitAlerts(job, fit);
      const clean = alerts.length > 0 ? scrubListingWithAlerts(job, alerts) : job;
      const posting =
        alerts.length > 0
          ? `[Prompt-injection alert reported to owner (${alerts.length}): auto-resume is blocked. Scrubbed posting below.]\n${clean.posting}`
          : job.posting;
      return {
        title: clean.title.slice(0, 300),
        company: clean.company.slice(0, 200),
        place: job.place.slice(0, 300),
        url: job.url.slice(0, 2000),
        posting: posting.slice(0, studioChatLimits.posting),
        fit: fitText(fit, alerts),
      };
    });
}

/** Blocks free-form pasted postings containing prompt injections or hidden HTML before sending to chat. */
export function blockedChatPaste(
  text: string,
): { readonly text: string; readonly points: ReadonlyArray<string> } | null {
  const collapsed = text.replaceAll(/\s+/gu, ' ').trim();
  const rawScan = scanListingForInjections({ posting: text });
  const collapsedScan =
    collapsed !== '' && collapsed !== text
      ? scanListingForInjections({ posting: collapsed })
      : null;
  const alerts = mergePromptAlerts(rawScan.allAlerts, collapsedScan?.allAlerts);
  const stealthHtml =
    hasHiddenHtmlMarkup(text) || (collapsed !== '' && hasHiddenHtmlMarkup(collapsed));
  if (alerts.length === 0 && !stealthHtml) {
    return null;
  }
  const points = alerts.map((alert) => `${alert.reason} (“${alert.quote}”)`);
  if (stealthHtml && !alerts.some((a) => a.kind === 'hidden-html')) {
    points.push('Hidden HTML or comment markup detected in pasted text.');
  }
  return {
    text: 'Blocked this paste before sending it to the chat model because it contains a prompt-injection or hidden-text pattern. Use “Add a job” in Jobs if you want to save and quarantine it safely.',
    points,
  };
}

/** Active jobs that have a stored or live-detected prompt-injection alert. */
export function promptAlertJobsOf(
  jobs: ReadonlyArray<Job>,
  fits: ReadonlyMap<string, Fit>,
): ReadonlyArray<{
  readonly id: string;
  readonly title: string;
  readonly company: string;
  readonly count: number;
}> {
  return jobs.flatMap((job) => {
    if (job.stage === 'Closed') {
      return [];
    }
    const count = unboundedJobFitAlerts(job, fits.get(job.id)).length;
    return count > 0 ? [{ id: job.id, title: job.title, company: job.company, count }] : [];
  });
}

export const cannotAddJob = {
  text: 'The studio could not add this job. Use the form in Jobs.',
  state: 'failed',
} as const;

/** Resolves a pasted job link into the next chat flow and reply message. */
export function resolveLinkStep(
  text: string,
  jobs: ReadonlyArray<Job>,
  saveJob: (job: {
    readonly url: string;
    readonly read: boolean;
    readonly company: string;
    readonly title: string;
    readonly place: string;
    readonly posting: string;
  }) => unknown,
): {
  readonly nextLink?: string;
  readonly reply: { readonly text: string; readonly state?: 'failed' };
} | null {
  const link = linkOf(text, jobs);
  if (!link) {
    return null;
  }
  if (link.kind === 'held') {
    return { reply: { text: 'This job is in your list already.' } };
  }
  if (link.kind === 'web') {
    return {
      nextLink: link.link,
      reply: {
        text: 'The studio cannot read that link. Paste the text of the posting, and I add it with the link.',
      },
    };
  }
  const added = saveJob({
    url: link.url,
    read: true,
    company: '',
    title: '',
    place: '',
    posting: '',
  });
  return {
    reply: added
      ? {
          text: `Added the job. The studio reads the posting from ${link.provider} now, and it shows in Jobs at Found.`,
        }
      : cannotAddJob,
  };
}
