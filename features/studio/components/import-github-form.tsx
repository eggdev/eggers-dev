import { FormSection } from '@features/studio/components/bank-parts';
import { Note } from '@features/studio/components/import-parts';
import { parseGithubRepo } from '@repo/bank/contract/import-route';
import type { MineGithubResult } from '@repo/bank/contract/import-route';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import { useRef, useState } from 'react';
import { View } from 'react-native';

type MineGithubReply =
  | { readonly ok: true; readonly result: MineGithubResult }
  | { readonly ok: false; readonly reason: string };

export type MineGithubFn = (
  repo: string,
  author: string,
  signal?: AbortSignal,
) => Promise<MineGithubReply>;

/**
 * In-Studio GitHub mining form: takes a GitHub repo URL or `owner/repo` slug
 * and optional author filter, calls `/studio/bank-mine`, and hands the mined
 * `bank-import` block directly to the import screen's Preview & Tick review.
 * Aborts on unmount and never overwrites text the owner edited while mining.
 */
export function MineGithubCard({
  onMine,
  draftRevision,
  onMined,
}: {
  readonly onMine: MineGithubFn;
  readonly draftRevision: number;
  readonly onMined: (result: MineGithubResult, startedRevision: number) => boolean;
}) {
  const [repo, setRepo] = useState('');
  const [author, setAuthor] = useState('');
  const [mining, setMining] = useState(false);
  const [error, setError] = useState<string>();
  const [statusNote, setStatusNote] = useState<string>();
  const controllerRef = useRef<AbortController | null>(null);
  const attemptRef = useRef(0);
  const mountedRef = useRef(true);

  const attachContainer = (node: View | null) => {
    mountedRef.current = node !== null;
    if (node === null) {
      attemptRef.current += 1;
      controllerRef.current?.abort();
    }
  };

  const runMine = async () => {
    if (mining) {
      return;
    }
    const trimmed = repo.trim();
    if (!parseGithubRepo(trimmed)) {
      setError('Enter a GitHub repository as owner/repo or https://github.com/owner/repo.');
      return;
    }
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    attemptRef.current += 1;
    const attempt = attemptRef.current;
    const startedRevision = draftRevision;
    setMining(true);
    setError(undefined);
    setStatusNote(undefined);
    const reply = await onMine(trimmed, author.trim(), controller.signal);
    if (!mountedRef.current || controller.signal.aborted || attemptRef.current !== attempt) {
      return;
    }
    setMining(false);
    if (!reply.ok) {
      setError(reply.reason);
      return;
    }
    const applied = onMined(reply.result, startedRevision);
    if (!applied) {
      setStatusNote(
        `Finished mining ${reply.result.repo}, but you edited the block while it ran. Press Mine again to replace it.`,
      );
      return;
    }
    const { projectsFound, factsFound, filesScanned, treeTruncated } = reply.result.summary;
    const filesLabel = treeTruncated
      ? `${filesScanned}+ files (partial tree)`
      : `${filesScanned} files`;
    setStatusNote(
      `Mined ${reply.result.repo} · ${projectsFound} ${projectsFound === 1 ? 'project' : 'projects'}, ${factsFound} ${factsFound === 1 ? 'fact' : 'facts'} from ${filesLabel}.`,
    );
  };

  return (
    <View ref={attachContainer}>
      <FormSection title="Mine from GitHub">
        <View className="gap-3">
          <Text variant="caption" tone="muted" className="text-pretty">
            Enter a GitHub repository to extract grounded projects and facts straight into the
            preview below. Nothing is added to your bank until you review and press Add.
          </Text>
          <TextField
            label="GitHub repository"
            placeholder="owner/repo or https://github.com/owner/repo"
            hint="Public repositories work immediately. Private repositories use GITHUB_TOKEN on the API."
            value={repo}
            error={error}
            onChangeText={(next) => {
              setRepo(next);
              if (error) {
                setError(undefined);
              }
            }}
            onSubmit={() => {
              void runMine();
            }}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            editable={!mining}
          />
          <TextField
            label="Your GitHub handle or email (optional)"
            placeholder="e.g. eggdev or you@example.com"
            hint="Filters sampled commits in multi-author repositories to scope your own work."
            value={author}
            onChangeText={setAuthor}
            onSubmit={() => {
              void runMine();
            }}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            editable={!mining}
          />
          <View className="flex-row flex-wrap items-center gap-3">
            <Button
              variant="primary"
              disabled={mining || repo.trim() === ''}
              onPress={() => {
                void runMine();
              }}
            >
              {mining ? 'Mining repository…' : 'Mine repository'}
            </Button>
            {statusNote ? <Note tone="subtle">{statusNote}</Note> : null}
          </View>
        </View>
      </FormSection>
    </View>
  );
}
