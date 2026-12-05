import { AgentFooter } from '@features/studio/components/agent-footer';
import { CompanyOpeningsTable } from '@features/studio/components/company-openings-table';
import type { CompanyOpeningRow } from '@features/studio/components/company-openings-table';
import { timeLabel } from '@features/studio/components/job-parts';
import { externalLink } from '@features/studio/components/parts';
import { useStudioRouter, webAddressOf } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import { boardOf, postingKeyOf } from '@repo/jobs/contract/boards';
import type { Job } from '@repo/jobs/contract/jobs';
import type { StudioCompany } from '@repo/jobs/ui/studio-companies';
import { useDisplayClock } from '@repo/sync/ui/clock';
import { View } from 'react-native';

type BoardResult = BoardOpenings | 'failed' | null;
const back = { label: 'Companies', href: studioPaths.companies } as const;

function trackedRows(jobs: ReadonlyArray<Job>, now: number): Array<CompanyOpeningRow> {
  return jobs
    .filter((job) => job.listed && (!job.closesAt || Date.parse(job.closesAt) > now))
    .map((job) => ({
      id: job.id,
      studioJobId: job.id,
      title: job.title,
      place: job.place,
      url: job.url,
      department: job.department ?? '',
      workplace: job.workplace ?? '',
      postedAt: job.postedAt ?? '',
    }));
}

function Openings({
  company,
  boardUrl,
  result,
  refresh,
}: {
  readonly company: StudioCompany;
  readonly boardUrl: string;
  readonly result: BoardResult;
  readonly refresh: () => void;
}) {
  const now = useDisplayClock();
  const board = boardOf(boardUrl);
  const live = result && result !== 'failed' ? result : null;
  const tracked = trackedRows(company.jobs, now);
  const saved = new Map(
    company.jobs.filter((job) => job.postingKey).map((job) => [job.postingKey, job.id]),
  );
  const rows =
    live && board
      ? live.openings.map((opening) => ({
          ...opening,
          studioJobId: saved.get(postingKeyOf(board, opening.id)),
        }))
      : tracked;
  const loading = Boolean(boardUrl && !result);
  return (
    <View className="gap-4">
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text variant="title">Current openings</Text>
        {boardUrl && !loading ? (
          <Button size="small" onPress={refresh}>
            {result === 'failed' ? 'Try again' : 'Refresh openings'}
          </Button>
        ) : null}
      </View>
      {loading ? (
        <Text role="status" tone="muted">
          Reading the company’s job board…
        </Text>
      ) : (
        <>
          {result === 'failed' ? (
            <Text role="alert" tone="muted">
              {tracked.length
                ? 'The job board is unavailable. Showing openings last recorded in Studio.'
                : 'The job board is unavailable. Try again or visit the employer’s jobs page.'}
            </Text>
          ) : null}
          {boardUrl === '' ? (
            <Text tone="muted">
              {tracked.length
                ? 'Showing openings tracked in Studio. The employer may list more on its careers page.'
                : 'Studio has no tracked openings for this company.'}
            </Text>
          ) : null}
          {live ? (
            <Text
              variant="caption"
              tone="muted"
            >{`From ${company.board?.provider} · Checked ${timeLabel(live.checkedAt)}`}</Text>
          ) : null}
          {rows.length > 0 ? <CompanyOpeningsTable openings={rows} /> : null}
          {live && rows.length === 0 ? (
            <Text tone="muted">The employer currently lists no openings on this board.</Text>
          ) : null}
        </>
      )}
    </View>
  );
}

export function CompanyScreen({
  id,
  company,
  boardUrl: liveUrl,
  result,
  refresh,
}: {
  readonly id: string;
  readonly company: StudioCompany | undefined;
  readonly boardUrl: string;
  readonly result: BoardResult;
  readonly refresh: () => void;
}) {
  const { PlaceScreen, ExternalLink } = useStudioRouter();
  const careers = webAddressOf(company?.careers ?? '');
  const boardUrl = webAddressOf(company?.board?.url ?? '');
  return (
    <PlaceScreen
      title={company?.name ?? 'Company'}
      back={back}
      scrollKey={`company-${id}`}
      contentClassName="mx-auto w-full max-w-5xl gap-8 px-4 py-6 desktop:px-8 desktop:py-10"
      footer={<AgentFooter placeholder="Ask about your jobs…" />}
    >
      {company ? (
        <>
          <View className="gap-2 border-b border-line pb-4">
            <Text variant="title">Organization</Text>
            {company.watched ? (
              <Text variant="caption" tone="muted">
                Watching in Studio
              </Text>
            ) : null}
            <View className="flex-row flex-wrap items-center gap-x-4">
              {company.domain ? (
                <ExternalLink href={`https://${company.domain}`} className={externalLink}>
                  {company.domain}
                </ExternalLink>
              ) : null}
              {careers && careers !== boardUrl ? (
                <ExternalLink href={careers} className={externalLink}>
                  Careers
                </ExternalLink>
              ) : null}
              {company.board && boardUrl ? (
                <ExternalLink
                  href={boardUrl}
                  className={externalLink}
                >{`${company.board.provider} jobs`}</ExternalLink>
              ) : null}
            </View>
            {!careers && !boardUrl ? (
              <Text variant="caption" tone="muted">
                No careers page or job board on file.
              </Text>
            ) : null}
          </View>
          <Openings
            key={liveUrl}
            company={company}
            boardUrl={liveUrl}
            result={result}
            refresh={refresh}
          />
        </>
      ) : (
        <Text tone="muted">This company could not be found in the directory.</Text>
      )}
    </PlaceScreen>
  );
}
