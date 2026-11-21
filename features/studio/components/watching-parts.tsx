import { SavedField } from '@features/studio/components/autosave';
import { FormSection } from '@features/studio/components/bank-parts';
import { boardsLabel, timeLabel, waitsForPull } from '@features/studio/components/job-parts';
import { Button } from '@repo/design-system/ui/button';
import { Switch } from '@repo/design-system/ui/switch';
import { Text } from '@repo/design-system/ui/text';
import { editPreferences, jobsLimits, pullNow } from '@repo/jobs/contract/jobs';
import type { Pull, WatchedCompany } from '@repo/jobs/contract/jobs';
import { cleanList } from '@repo/jobs/contract/preferences';
import { usePreferences } from '@repo/jobs/ui/use-jobs';
import { useCommand, usePendingCommand } from '@repo/sync/ui/sync-provider';
import { View } from 'react-native';

/*
 * The parts of the watching screen that stand on their own: "Pull now" with
 * the progress of the pull, and the preferences.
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
  let line = 'The studio reads each watched job board once a day.';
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
