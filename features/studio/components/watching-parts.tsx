import { SavedField } from '@features/studio/components/autosave';
import { FormSection } from '@features/studio/components/bank-parts';
import { boardsLabel, timeLabel, waitsForPull } from '@features/studio/components/job-parts';
import { Button } from '@repo/design-system/ui/button';
import { Switch } from '@repo/design-system/ui/switch';
import { Text } from '@repo/design-system/ui/text';
import { pullNow } from '@repo/jobs/contract/board-openings';
import type { Pull } from '@repo/jobs/contract/board-openings';
import { boardUrlOf, providerNames } from '@repo/jobs/contract/boards';
import { addCompany, editPreferences, jobsLimits } from '@repo/jobs/contract/jobs';
import type { Job, WatchedCompany } from '@repo/jobs/contract/jobs';
import { cleanList } from '@repo/jobs/contract/preferences';
import {
  boardOfJob,
  readsOn,
  setSource,
  sourceLimits,
  sourceNames,
  sourceProblemSentences,
} from '@repo/jobs/contract/sources';
import type { Source, SourceId } from '@repo/jobs/contract/sources';
import { useCompanies, usePreferences, useSources } from '@repo/jobs/ui/use-jobs';
import { useDisplayClock } from '@repo/sync/ui/clock';
import { useCommand, usePendingCommand } from '@repo/sync/ui/sync-provider';
import { View } from 'react-native';

/*
 * The parts of the watching screen that stand on their own: "Pull now" with
 * the progress of the pull, the sources past the watched companies, and the
 * preferences. "Watch this company" on a found job is here too, beside the
 * list it adds to.
 */

/**
 * "Pull now", with the progress and the result of the pull. The command
 * waits for the server, and the button stays off while a pull runs, so a
 * second press never starts a second pull.
 */
export function PullPanel({
  companies,
  pull,
}: {
  readonly companies: ReadonlyArray<WatchedCompany>;
  readonly pull: Pull | undefined;
}) {
  const { run, pending, refused } = usePendingCommand(pullNow);
  const running = pull?.running === true;
  const read = companies.filter((company) => !waitsForPull(company, pull)).length;
  const failed = companies.filter((company) => company.lastProblem !== '').length;
  let line = 'The studio reads each watched job board every hour.';
  if (refused) {
    line = `The pull did not start. ${refused.reason}`;
  } else if (pending && !running) {
    line = 'Starting the pull…';
  } else if (running) {
    line = `Pulling… ${read} of ${boardsLabel(companies.length)} read.`;
  } else if (pull?.finishedAt) {
    line =
      failed > 0
        ? `Last pull ${timeLabel(pull.finishedAt)}. ${boardsLabel(failed)} could not be read; each one says why below.`
        : `Last pull ${timeLabel(pull.finishedAt)}. Each job board was read.`;
  }
  return (
    <View className="gap-3 rounded-surface border border-line bg-surface-raised p-4">
      <View className="flex-row flex-wrap items-center justify-between gap-3">
        <Text
          role="status"
          aria-live="polite"
          variant="caption"
          tone={refused ? 'danger' : 'muted'}
          className="min-w-0 flex-1 basis-64 text-pretty tabular-nums"
        >
          {line}
        </Text>
        <Button
          variant="primary"
          size="small"
          disabled={running || pending || companies.length === 0}
          aria-busy={running || pending || undefined}
          onPress={() => run({})}
        >
          {running || pending ? 'Pulling…' : 'Pull now'}
        </Button>
      </View>
    </View>
  );
}

/** The items of a list as the owner types them: separated by commas or new lines. */
const itemsOf = (text: string) => cleanList(text.split(/[,\n]/u));

/** One list of the preferences as a field that saves itself. */
function ListField({
  label,
  hint,
  items,
  save,
}: {
  readonly label: string;
  readonly hint: string;
  readonly items: ReadonlyArray<string>;
  readonly save: (items: Array<string>) => void;
}) {
  return (
    <SavedField
      label={label}
      hint={hint}
      value={items.join(', ')}
      storedOf={(text) => itemsOf(text).join(', ')}
      problemOf={(text) =>
        itemsOf(text).length > jobsLimits.words
          ? `Keep the list to ${jobsLimits.words} items.`
          : undefined
      }
      save={(text) => save(itemsOf(text))}
      note={(text) => {
        const count = itemsOf(text).length;
        if (count === 0) {
          return '';
        }
        return count === 1 ? '1 item' : `${count} items`;
      }}
      autoCapitalize="none"
      autoComplete="off"
    />
  );
}

/** The preferences: five lists and the remote switch. Each one saves itself. */
export function Preferences({ track }: { readonly track: (transactionId: string) => void }) {
  const preferences = usePreferences();
  const edit = useCommand(editPreferences);
  return (
    <FormSection title="Preferences">
      <Text variant="caption" tone="muted" className="-mt-2 text-pretty">
        The next pull keeps only the postings that suit these. With every list empty, it keeps each
        job of your watched companies. Jobs found before stay.
      </Text>
      <ListField
        label="Title words"
        hint="A title must hold one of these words, such as engineer, developer. Separate them with commas."
        items={preferences.titleWords}
        save={(titleWords) => track(edit({ titleWords }))}
      />
      <ListField
        label="Words that rule a title out"
        hint="A title with one of these words is left out, such as intern, sales."
        items={preferences.excludedWords}
        save={(excludedWords) => track(edit({ excludedWords }))}
      />
      <ListField
        label="Places to accept"
        hint="The posting's place must hold one of these, such as Oslo, Norway. Leave it empty to accept every place."
        items={preferences.places}
        save={(places) => track(edit({ places }))}
      />
      <Switch
        label="Remote jobs count"
        hint="Keeps a remote job even when its place is not in your list."
        checked={preferences.remote}
        onCheckedChange={(remote) => track(edit({ remote }))}
      />
      <ListField
        label="Companies to leave out"
        hint="Each posting of these companies is left out, by the company name you gave it."
        items={preferences.leftOut}
        save={(leftOut) => track(edit({ leftOut }))}
      />
    </FormSection>
  );
}

/** What each source reads, how often, and its limit, as the switch's hint. */
function hintOf(id: SourceId, total: number): string {
  switch (id) {
    case 'catalog': {
      const boards =
        total > 0
          ? `${total.toLocaleString('en-US')} ${total === 1 ? 'company' : 'companies'}`
          : 'thousands of companies';
      return `The public job boards of ${boards} on Greenhouse, Lever and Ashby, each read once a day.`;
    }
    case 'hn': {
      return 'The new posts of this month’s “Who is hiring?” thread, read once a day.';
    }
    case 'x': {
      return `Hiring posts with your title words, four times a day, at most ${sourceLimits.xReadsPerDay} posts a day.`;
    }
  }
}

/** "1 job" or "3 jobs". */
const jobsLabel = (count: number) => (count === 1 ? '1 job' : `${count} jobs`);

/**
 * What a source's last read says: when, how far the catalog got today, the
 * posts of X read today, and the jobs it found that are in the list, or
 * why it reads nothing.
 */
export function sourceStatus(
  source: Source & { readonly id: SourceId },
  found: number,
  hasTitleWords: boolean,
  now: number,
): { readonly text: string; readonly failed: boolean } {
  if (source.id === 'x' && !source.available) {
    return {
      text: 'Off: the server has no X key. It reads nothing until the owner sets X_BEARER_TOKEN.',
      failed: true,
    };
  }
  if (!source.enabled) {
    return { text: 'Off. The jobs it found stay in your list.', failed: false };
  }
  if (!hasTitleWords) {
    return { text: 'Reads nothing until you add title words below.', failed: false };
  }
  if (source.lastReadAt === '') {
    return { text: 'Not read yet.', failed: false };
  }
  const when = timeLabel(source.lastReadAt);
  if (source.problem !== '') {
    return { text: `${sourceProblemSentences[source.problem]} Tried ${when}.`, failed: true };
  }
  const parts = [`Read ${when}.`];
  if (source.id === 'catalog' && source.total > 0) {
    parts.push(
      `${Math.min(source.progress, source.total).toLocaleString('en-US')} of ${source.total.toLocaleString('en-US')} boards read today.`,
    );
  }
  if (source.id === 'x') {
    parts.push(
      `${readsOn(source, new Date(now))} of ${sourceLimits.xReadsPerDay} posts read today.`,
    );
  }
  parts.push(`${jobsLabel(found)} in your list.`);
  return { text: parts.join(' '), failed: false };
}

/**
 * The sources past the watched companies: the board catalog, Hacker News
 * and X. Each has its switch, what it reads and its limit, its last read and
 * the jobs it found; X says how many of its 50 posts it read today.
 */
export function SourcesPanel({
  jobs,
  track,
}: {
  readonly jobs: ReadonlyArray<Job>;
  readonly track: (transactionId: string) => void;
}) {
  const sources = useSources();
  const preferences = usePreferences();
  const set = useCommand(setSource);
  const now = useDisplayClock();
  const hasTitleWords = preferences.titleWords.some((word) => word.trim() !== '');
  return (
    <FormSection title="Past your watched companies">
      <Text variant="caption" tone="muted" className="-mt-2 text-pretty">
        These sources find companies you may not know. They keep only the postings whose title holds
        one of your title words, and each posting shows once, however many sources find it.
      </Text>
      <View role="list" aria-label="Sources" className="-mt-2">
        {sources.map((source) => {
          const status = sourceStatus(
            source,
            jobs.filter((job) => job.foundBy === source.id).length,
            hasTitleWords,
            now,
          );
          return (
            <View
              key={source.id}
              role="listitem"
              className="gap-1 border-t border-line py-4 first:border-t-0"
            >
              <Switch
                label={sourceNames[source.id]}
                hint={hintOf(source.id, source.total)}
                checked={source.enabled && (source.id !== 'x' || source.available)}
                disabled={source.id === 'x' && !source.available}
                onCheckedChange={(enabled) => track(set({ id: source.id, enabled }))}
              />
              <Text
                variant="caption"
                tone={status.failed ? 'danger' : 'subtle'}
                className="text-pretty tabular-nums"
              >
                {status.text}
              </Text>
            </View>
          );
        })}
      </View>
    </FormSection>
  );
}

/**
 * "Watch <company>" on a job that a source found on a job board whose
 * company the owner does not watch yet. One press adds the company, and its
 * board moves to the hourly pull; its jobs become the pull's.
 */
export function WatchFromJob({
  job,
  track,
}: {
  readonly job: Job;
  readonly track: (transactionId: string) => void;
}) {
  const companies = useCompanies();
  const add = useCommand(addCompany);
  const board = job.foundBy ? boardOfJob(job) : undefined;
  if (!board) {
    return null;
  }
  const boardUrl = boardUrlOf(board);
  const name = job.company.trim() || board.name;
  const watched = companies.find(
    (company) => company.boardUrl.toLowerCase() === boardUrl.toLowerCase(),
  );
  if (watched) {
    return (
      <Text variant="caption" tone="muted" role="status" className="text-pretty">
        {`You watch ${watched.name || name}. The hourly pull reads its ${providerNames[board.provider]} board.`}
      </Text>
    );
  }
  return (
    <View className="flex-row flex-wrap items-center gap-3">
      <Button size="small" onPress={() => track(add({ name, boardUrl }))}>
        {`Watch ${name}`}
      </Button>
      <Text variant="caption" tone="subtle" className="min-w-0 flex-1 basis-48 text-pretty">
        Its job board then joins your watched companies, read each hour.
      </Text>
    </View>
  );
}
