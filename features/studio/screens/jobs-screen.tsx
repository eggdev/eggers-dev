import { AgentFooter } from '@features/studio/components/agent-footer';
import { BrowseCompanies, boardsLabel } from '@features/studio/components/job-parts';
import {
  buildSearchIndex,
  countsOf,
  filterOf,
  isStrongFresh,
  jobFilters,
  jobOrders,
  orderOf,
  orderedJobs,
  searchWords,
  shownJobs,
} from '@features/studio/components/jobs-list';
import type { JobOrder } from '@features/studio/components/jobs-list';
import { EmptyState } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { TriageDigestBar } from '@features/studio/components/triage-digest-bar';
import { VirtualJobsList } from '@features/studio/components/virtual-jobs-list';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { Nav, NavItem } from '@repo/design-system/ui/nav';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import { followUpDue } from '@repo/jobs/contract/application-summary';
import { hasJobAlerts } from '@repo/jobs/contract/prompt-guard';
import { useCompanies, useFits, useJobs } from '@repo/jobs/ui/use-jobs';
import { useDisplayClock } from '@repo/sync/ui/clock';
import { useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import type { TextInput } from 'react-native';

/** How long the search waits after the last key before it filters. */
const searchPause = 200;

/** What an empty stage filter says. */
const emptyFilter: Record<string, { title: string; body: string }> = {
  found: {
    title: 'No jobs at Found',
    body: 'New jobs from the hourly pull, and jobs you add by hand, start at Found.',
  },
  saved: {
    title: 'No jobs at Saved',
    body: 'Set a job to Saved from the list or from its page to keep it here.',
  },
  applied: {
    title: 'No jobs at Applied',
    body: 'When you apply for a job, set its stage to Applied, and it shows here.',
  },
  interviewing: {
    title: 'No jobs at Interviewing',
    body: 'Set a job to Interviewing once a company talks to you about it.',
  },
  flagged: {
    title: 'No flagged jobs',
    body: 'Listings that carry hidden instructions or canary traps show here, and never auto-generate a resume.',
  },
  closed: {
    title: 'No closed jobs',
    body: 'A job you close leaves All and stays here. A later pull never adds it again.',
  },
  all: {
    title: 'Every job is closed',
    body: 'Closed jobs are under Closed. New jobs from the hourly pull show here.',
  },
};

/** What the order says in the count line and the name of the list. */
const orderWords = {
  fit: 'best fit first',
  strong: 'strong & fresh first',
  newest: 'newest first',
} as const;

/** "12 jobs, 2 strong & fresh, best fit first", or the count of a search. */
function countLine(
  count: number,
  strong: number,
  order: JobOrder,
  search: string,
  filterLabel: string,
): string {
  const jobsWord = count === 1 ? '1 job' : `${count} jobs`;
  if (search.trim() !== '') {
    return `${jobsWord} in ${filterLabel} for “${search.trim()}”`;
  }
  return `${jobsWord}, ${strong > 0 ? `${strong} strong & fresh, ` : ''}${orderWords[order]}`;
}

/** The quiet status buttons under the job count (prompt alerts, follow-ups due, failed boards). */
function JobsStatusRow({
  flaggedOpen,
  filterId,
  order,
  due,
  failed,
}: {
  readonly flaggedOpen: number;
  readonly filterId: string;
  readonly order: JobOrder;
  readonly due: number;
  readonly failed: number;
}) {
  const { Link } = useStudioRouter();
  return (
    <>
      <View className="flex-row flex-wrap gap-2">
        <BrowseCompanies />
        {flaggedOpen > 0 && filterId !== 'flagged' ? (
          <Link href={studioPaths.jobsAt('flagged', order)}>
            <Button size="compact">
              <Text variant="caption" tone="danger" className="font-medium">
                {flaggedOpen === 1
                  ? '1 prompt-injection alert'
                  : `${flaggedOpen} prompt-injection alerts`}
              </Text>
              <Icon name="chevron-right" className="text-fg-muted" />
            </Button>
          </Link>
        ) : null}
        {due > 0 ? (
          <Link href={studioPaths.applications}>
            <Button size="compact">
              <Text variant="caption" tone="danger" className="font-medium">
                {due === 1 ? '1 follow-up due' : `${due} follow-ups due`}
              </Text>
              <Icon name="chevron-right" className="text-fg-muted" />
            </Button>
          </Link>
        ) : null}
        <Link href={studioPaths.applications}>
          <Button size="compact">
            <Text variant="caption" className="font-medium">
              Applications
            </Text>
            <Icon name="chevron-right" className="text-fg-muted" />
          </Button>
        </Link>
      </View>
      {failed > 0 ? (
        <Link href={studioPaths.watching}>
          <Button size="compact" className="self-start">
            <Text variant="caption" className="font-medium">
              {`${boardsLabel(failed)} could not be read in the last pull`}
            </Text>
            <Icon name="chevron-right" className="text-fg-muted" />
          </Button>
        </Link>
      ) : null}
    </>
  );
}

/**
 * Jobs: every job the hourly pull found and every job the owner added, the
 * best fit first, the strong and fresh matches first, or the newest first. The stage filter and the order live
 * in the address, so a view can be linked to and the Back button keeps it.
 * The stages wrap onto a second row on a narrow screen, so every stage and
 * its count stays in view. The stage of each job changes from its row. A
 * follow-up that is due, and a board whose last read failed, each get one
 * quiet line that opens where to act.
 */
export function JobsScreen({
  stage: stageId,
  order: orderId,
}: {
  readonly stage?: string;
  readonly order?: string;
}) {
  const rawJobs = useJobs();
  const fits = useFits();
  const now = useDisplayClock();
  const order = orderOf(orderId);
  const jobs = useMemo(() => orderedJobs(rawJobs, fits, order, now), [rawJobs, fits, order, now]);
  const searchIndex = useMemo(() => buildSearchIndex(rawJobs), [rawJobs]);
  const companies = useCompanies();
  const { Link, OnLeave, PlaceScreen } = useStudioRouter();
  const filter = filterOf(stageId);
  const counts = useMemo(() => countsOf(jobs, fits), [jobs, fits]);
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const field = useRef<TextInput>(null);
  const cancelTimer = () => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  };
  const search = (text: string) => {
    setQuery(text);
    cancelTimer();
    timer.current = setTimeout(() => setApplied(text), searchPause);
  };
  // The button goes with the empty state, so the focus returns to the search.
  const clear = () => {
    search('');
    field.current?.focus();
  };
  const words = useMemo(() => searchWords(applied), [applied]);
  const shown = useMemo(
    () => shownJobs(jobs, filter, words, fits, searchIndex),
    [jobs, filter, words, fits, searchIndex],
  );
  const failed = useMemo(
    () => companies.filter((company) => company.lastProblem !== '').length,
    [companies],
  );
  const due = useMemo(() => jobs.filter((job) => followUpDue(job, now)).length, [jobs, now]);
  const flaggedOpen = useMemo(
    () =>
      jobs.filter((job) => job.stage !== 'Closed' && hasJobAlerts(job, fits.get(job.id))).length,
    [jobs, fits],
  );
  const visibleFilters = jobFilters.filter(
    (item) => !item.flagged || (counts[item.id] ?? 0) > 0 || filter.id === item.id,
  );
  const strong = useMemo(
    () => shown.filter((job) => isStrongFresh(job, fits.get(job.id), now)).length,
    [shown, fits, now],
  );
  const emptyList =
    words.length > 0 ? (
      <EmptyState
        title={`No job in ${filter.label} matches “${applied.trim()}”`}
        body="Search looks at the company, the title and the place. Try another word."
        action={
          <Button size="small" onPress={clear}>
            Clear search
          </Button>
        }
      />
    ) : (
      <EmptyState
        title={emptyFilter[filter.id]?.title ?? 'No jobs here'}
        body={emptyFilter[filter.id]?.body ?? ''}
        action={
          filter.id === 'all' ? undefined : (
            <Link href={studioPaths.jobsAt('all', order)} replace>
              <Button size="small">Show all jobs</Button>
            </Link>
          )
        }
      />
    );
  const controls = (
    <>
      <TriageDigestBar />
      <View className="gap-2 px-4 pt-4 pb-3 desktop:px-5">
        <TextField
          ref={field}
          label="Search your jobs"
          placeholder="Company, title or place"
          value={query}
          onChangeText={search}
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect={false}
          className="desktop:max-w-md"
        />
        <View className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <Text variant="caption" tone="muted" role="status" className="tabular-nums">
            {countLine(shown.length, strong, order, words.length > 0 ? applied : '', filter.label)}
          </Text>
          <Nav variant="top" aria-label="Order of the jobs">
            {jobOrders.map((item) => (
              <Link key={item.id} href={studioPaths.jobsAt(filter.id, item.id)} replace>
                <NavItem label={item.label} selected={item.id === order} />
              </Link>
            ))}
          </Nav>
        </View>
        <JobsStatusRow
          flaggedOpen={flaggedOpen}
          filterId={filter.id}
          order={order}
          due={due}
          failed={failed}
        />
      </View>
    </>
  );
  return (
    <PlaceScreen
      title="Jobs"
      scrollKey={`jobs-${filter.id}`}
      scrollable={jobs.length === 0}
      action={
        <View className="flex-row items-center gap-2">
          <Link href={studioPaths.watching}>
            <Button size="compact">Watching</Button>
          </Link>
          <Link href={studioPaths.addJob}>
            <Button size="compact">
              <Icon name="plus" className="text-fg-muted" />
              <Text variant="caption" className="font-medium">
                Add a job
              </Text>
            </Button>
          </Link>
        </View>
      }
      bar={
        <View className="min-h-10 shrink-0 justify-center border-b border-line px-2.5 py-1.5 desktop:px-3.5">
          <Nav
            variant="top"
            aria-label="Job stages"
            className="flex-wrap gap-y-1 pointer-coarse:gap-y-3"
          >
            {visibleFilters.map((item) => (
              <Link key={item.id} href={studioPaths.jobsAt(item.id, order)} replace>
                <NavItem
                  label={item.label}
                  count={String(counts[item.id] ?? 0)}
                  selected={item.id === filter.id}
                />
              </Link>
            ))}
          </Nav>
        </View>
      }
      footer={<AgentFooter placeholder="Ask about these jobs…" />}
      contentClassName="pb-8"
    >
      <OnLeave run={cancelTimer} />
      {jobs.length === 0 ? (
        <>
          <TriageDigestBar />
          <EmptyState
            title="No jobs yet"
            body={
              companies.length === 0
                ? 'Watch the job board of a company, and the studio pulls its jobs each hour. You can also add a job by hand.'
                : 'None of the jobs on your watched boards suit your preferences yet. The studio pulls the boards each hour. You can also add a job by hand.'
            }
            action={
              <View className="flex-row flex-wrap justify-center gap-2">
                <BrowseCompanies />
                <Link href={studioPaths.watching}>
                  <Button size="small">
                    {companies.length === 0 ? 'Watch a company' : 'Open watching'}
                  </Button>
                </Link>
                <Link href={studioPaths.addJob}>
                  <Button size="small">Add a job</Button>
                </Link>
              </View>
            }
          />
        </>
      ) : (
        <VirtualJobsList
          scrollKey={`jobs-${filter.id}`}
          header={controls}
          empty={emptyList}
          ariaLabel={`${filter.label} jobs, ${orderWords[order]}`}
          jobs={shown}
          fits={fits}
          now={now}
        />
      )}
    </PlaceScreen>
  );
}
