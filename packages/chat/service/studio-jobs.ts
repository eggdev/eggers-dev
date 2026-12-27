import * as Chat from '@repo/chat/contract/chat';
import * as Jobs from '@repo/chat/repo/studio-jobs';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as PromptRules from '@repo/jobs/contract/prompt-rules';
import * as Fields from '@repo/sync/contract/fields';
import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

const words = (text: string) =>
  text
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

function namedIds(
  message: string,
  jobs: ReadonlyArray<{ readonly id: string; readonly title: string; readonly company: string }>,
) {
  const said = ` ${words(message)} `;
  const names = (value: string) => {
    const name = words(value);
    return name.length >= 3 && said.includes(` ${name} `);
  };
  return jobs
    .filter(({ title, company }) => names(title) || names(company))
    .slice(0, Chat.studioChatLimits.details)
    .map(({ id }) => id);
}

const alertsOf = (json: string) =>
  SyncDb.fromJson(json, PromptGuard.promptAlertsField.promptAlerts.of);

type DetailedJob = Effect.Success<ReturnType<typeof Jobs.jobDetails>>[number];

const points = (json: string | null) =>
  SyncDb.fromJson(json, Fields.list(Fields.shape({ text: 'string' })));
const names = (json: string | null) =>
  SyncDb.fromJson(json, Fields.list(Fields.shape({ name: 'string' })));

function fitText(state: string | null, rating: string): string {
  if (state === 'rated') {
    return rating.slice(0, 4000);
  }
  return state === 'rating' ? 'Being rated.' : 'Not rated.';
}

function jobDetailOf(row: DetailedJob): Chat.StudioMessage['details'][number] {
  const job = { ...row, promptAlerts: alertsOf(row.prompt_alerts) };
  const fit = {
    summary: row.summary,
    strengths: points(row.strengths),
    gaps: SyncDb.fromJson(row.gaps, Fields.list('string')),
    stops: points(row.stops),
    qualifications: points(row.qualifications),
    skills: names(row.skills),
    technologies: names(row.technologies),
  };
  const alerts = PromptGuard.unboundedJobFitAlerts(job, fit);
  const clean = alerts.length > 0 ? PromptGuard.scrubListingWithAlerts(job, alerts) : job;
  const posting =
    alerts.length > 0
      ? `[Prompt-injection alert reported to owner (${alerts.length}): auto-resume is blocked. Scrubbed posting below.]\n${clean.posting}`
      : row.posting;

  const avoidTerms = PromptGuard.allAvoidTermsOf(alerts);
  const cleanText = (text: string) => PromptRules.isCleanFitText(text, avoidTerms);
  const summary = (fit.summary ?? '')
    .split(/(?<=[.!?])\s+/u)
    .filter(cleanText)
    .join(' ')
    .trim();
  const recommendation =
    row.recommendation && cleanText(row.recommendation) ? row.recommendation : 'no advice';
  const rating = [
    `Fit ${row.score} of 10, ${recommendation}.`,
    summary,
    ...fit.stops.filter(({ text }) => cleanText(text)).map(({ text }) => `Hard stop: ${text}`),
    ...(row.grade && cleanText(row.grade) ? [`Qualifications grade ${row.grade}.`] : []),
    ...fit.strengths.filter(({ text }) => cleanText(text)).map(({ text }) => `Strength: ${text}`),
    ...fit.gaps.filter(cleanText).map((text) => `Gap: ${text}`),
  ]
    .filter(Boolean)
    .join(' ');

  return {
    title: clean.title.slice(0, 300),
    company: clean.company.slice(0, 200),
    place: clean.place.slice(0, 300),
    url: cleanText(row.url) ? row.url.slice(0, 2000) : '',
    posting: posting.slice(0, Chat.studioChatLimits.posting),
    fit: fitText(row.state, rating),
  };
}

/** Fills omitted context from the same organization whose bank the route reads. */
export function studioMessageWithJobs(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  input: Chat.StudioChatInput,
) {
  return Effect.gen(function* () {
    let { jobs, details } = input;
    if (jobs === undefined || jobs === null) {
      const recent = yield* Jobs.recentJobs(db, organizationId);
      jobs = recent.map(({ title, company, stage, score, prompt_alerts }) => {
        const listing = { title, company, posting: '', promptAlerts: alertsOf(prompt_alerts) };
        const alerts = PromptGuard.unboundedJobFitAlerts(listing);
        const clean =
          alerts.length > 0 ? PromptGuard.scrubListingWithAlerts(listing, alerts) : listing;
        return {
          title: clean.title.slice(0, 300),
          company: clean.company.slice(0, 200),
          stage,
          score,
        };
      });
    }
    if (details === undefined || details === null) {
      const ids = input.jobId
        ? [input.jobId]
        : namedIds(input.message, yield* Jobs.jobNames(db, organizationId));
      const rows = ids.length > 0 ? yield* Jobs.jobDetails(db, organizationId, ids) : [];
      details = rows.map(jobDetailOf);
    }
    return { ...input, jobs, details } satisfies Chat.StudioMessage;
  });
}
