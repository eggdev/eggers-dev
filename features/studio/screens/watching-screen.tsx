import { AgentFooter } from '@features/studio/components/agent-footer';
import { SavedField, SaveStatus, useSaving } from '@features/studio/components/autosave';
import { FormSection } from '@features/studio/components/bank-parts';
import { CareerDirectionSection } from '@features/studio/components/career-direction-parts';
import { HardStops } from '@features/studio/components/hard-stops-parts';
import { BrowseCompanies, readStatus } from '@features/studio/components/job-parts';
import { detailColumn } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { Preferences, PullPanel, SourcesPanel } from '@features/studio/components/watching-parts';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { InlineConfirm } from '@repo/design-system/ui/inline-confirm';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import type { Pull } from '@repo/jobs/contract/board-openings';
import {
  boardLinkProblem,
  boardOf,
  boardUrlOf,
  providerNames,
  supportedBoards,
} from '@repo/jobs/contract/boards';
import { addCompany, editCompany, jobsLimits, removeCompany } from '@repo/jobs/contract/jobs';
import type { WatchedCompany } from '@repo/jobs/contract/jobs';
import { useCompanies, useJobs, usePull } from '@repo/jobs/ui/use-jobs';
import { useCommand } from '@repo/sync/ui/sync-provider';
import { useState } from 'react';
import { View } from 'react-native';

const back = { label: 'Jobs', href: studioPaths.jobs } as const;

/** A board link as the studio stores it, or the text as typed when it names no board. */
function storedLink(text: string): string {
  const board = boardOf(text);
  return board ? boardUrlOf(board) : text.trim();
}

/** The board link without `https://`, as a row shows it. */
const shownLink = (link: string) => link.replace(/^https:\/\//u, '');

/** Why a board link cannot be watched: not a supported board, or one watched already. */
function linkProblemAmong(companies: ReadonlyArray<WatchedCompany>, companyId: string) {
  return (text: string) => {
    const problem = boardLinkProblem(text);
    if (problem) {
      return problem;
    }
    const link = storedLink(text);
    return companies.some((company) => company.boardUrl === link && company.id !== companyId)
      ? 'You watch this job board already.'
      : undefined;
  };
}

/**
 * One watched company: its name, its board and what its last read said. Edit
 * shows its two fields in place, each saving itself. Remove asks first, and
 * the jobs it gave stay.
 */
function CompanyRow({
  company,
  companies,
  pull,
  track,
}: {
  readonly company: WatchedCompany;
  readonly companies: ReadonlyArray<WatchedCompany>;
  readonly pull: Pull | undefined;
  readonly track: (transactionId: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const edit = useCommand(editCompany);
  const remove = useCommand(removeCompany);
  const board = boardOf(company.boardUrl);
  const status = readStatus(company, pull);
  const name = company.name.trim() || board?.name || 'Unnamed company';
  return (
    <View role="listitem" className="gap-3 border-t border-line py-4 first:border-t-0">
      <View className="flex-row items-start gap-3">
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="label" numberOfLines={2}>
            {name}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {board ? `${providerNames[board.provider]} · ` : ''}
            {shownLink(company.boardUrl)}
          </Text>
          <Text
            variant="caption"
            tone={status.failed ? 'danger' : 'subtle'}
            className="text-pretty tabular-nums"
          >
            {status.text}
          </Text>
        </View>
        <View className="flex-row items-center gap-2">
          <Button
            size="small"
            aria-expanded={editing}
            aria-label={editing ? `Done editing ${name}` : `Edit ${name}`}
            onPress={() => setEditing(!editing)}
          >
            {editing ? 'Done' : 'Edit'}
          </Button>
          <InlineConfirm
            iconOnly
            label={`Stop watching ${name}`}
            question={`Stop watching ${name}? Its jobs stay in your list.`}
            confirmLabel="Stop watching"
            onConfirm={() => track(remove({ id: company.id }))}
          />
        </View>
      </View>
      {editing ? (
        <View className="gap-4 rounded-surface border border-line bg-surface p-4">
          <SavedField
            label="Company name"
            value={company.name}
            save={(text) => track(edit({ id: company.id, name: text }))}
            maxLength={jobsLimits.company}
            autoComplete="organization"
            autoFocus
          />
          <SavedField
            label="Job board link"
            hint={`A ${supportedBoards} job board. A new link reads the board again.`}
            value={company.boardUrl}
            save={(boardUrl) => track(edit({ id: company.id, boardUrl }))}
            storedOf={storedLink}
            problemOf={linkProblemAmong(companies, company.id)}
            maxLength={jobsLimits.link}
            inputMode="url"
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
      ) : null}
    </View>
  );
}

/**
 * The form that watches a company. The link is checked when the owner adds
 * it: a link to a board the studio cannot read shows its error under the
 * field and is not saved.
 */
function AddCompany({
  companies,
  track,
}: {
  readonly companies: ReadonlyArray<WatchedCompany>;
  readonly track: (transactionId: string) => void;
}) {
  const add = useCommand(addCompany);
  const [name, setName] = useState('');
  const [link, setLink] = useState('');
  const [error, setError] = useState<string>();
  const problemOf = linkProblemAmong(companies, '');
  const submit = () => {
    const problem = problemOf(link);
    setError(problem);
    const board = boardOf(link);
    if (problem || !board) {
      return;
    }
    track(add({ name: name.trim() || board.name, boardUrl: boardUrlOf(board) }));
    setName('');
    setLink('');
  };
  return (
    <View className="gap-4">
      <TextField
        label="Job board link"
        hint={`Paste the link to a ${supportedBoards} job board, such as jobs.lever.co/yourcompany.`}
        value={link}
        error={error}
        onChangeText={(text) => {
          setLink(text);
          if (error && problemOf(text) === undefined) {
            setError(undefined);
          }
        }}
        onSubmitEditing={submit}
        maxLength={jobsLimits.link}
        inputMode="url"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="url"
      />
      <TextField
        label="Company name"
        hint="Leave it empty to use the name in the link."
        value={name}
        onChangeText={setName}
        onSubmitEditing={submit}
        maxLength={jobsLimits.company}
        autoComplete="organization"
      />
      <Button className="self-start" onPress={submit}>
        Watch company
      </Button>
    </View>
  );
}

/**
 * Watching: the companies whose job boards the studio reads each hour, the
 * sources that find jobs past them, and the preferences that decide which
 * postings become jobs. "Pull now" reads every watched board at once. Each
 * company and source says when it was last read and what it gave, or why it
 * could not be read.
 */
export function WatchingScreen() {
  const companies = useCompanies();
  const jobs = useJobs();
  const pull = usePull();
  const { PlaceScreen } = useStudioRouter();
  const saving = useSaving();
  return (
    <PlaceScreen
      title="Watching"
      back={back}
      action={<BrowseCompanies />}
      scrollKey="watching"
      contentClassName={detailColumn}
      footer={<AgentFooter placeholder="Ask about your jobs…" />}
    >
      <View className="gap-1">
        <Text variant="caption" tone="muted" className="text-pretty">
          The studio reads the job boards of your watched companies each hour, and the sources below
          once a day or more, within their limits.
        </Text>
        <SaveStatus pending={saving.pending} refused={saving.refused} edited={saving.edited} />
      </View>
      <PullPanel companies={companies} pull={pull} />
      <FormSection title="Watched companies">
        {companies.length === 0 ? (
          <Text variant="caption" tone="muted" className="-mt-2 text-pretty">
            You watch no company yet. Add the job board of a company you would like to work for.
          </Text>
        ) : (
          <View role="list" aria-label="Watched companies" className="-mt-4">
            {companies.map((company) => (
              <CompanyRow
                key={company.id}
                company={company}
                companies={companies}
                pull={pull}
                track={saving.track}
              />
            ))}
          </View>
        )}
        <View className="gap-4 border-t border-line pt-5">
          <Text variant="label" role="heading" aria-level={3}>
            Watch a company
          </Text>
          <AddCompany companies={companies} track={saving.track} />
        </View>
      </FormSection>
      <SourcesPanel jobs={jobs} track={saving.track} />
      <Preferences track={saving.track} />
      <CareerDirectionSection track={saving.track} />
      <HardStops track={saving.track} />
    </PlaceScreen>
  );
}
