import { AgentFooter } from '@features/studio/components/agent-footer';
import { FormSection } from '@features/studio/components/bank-parts';
import { MineGithubCard } from '@features/studio/components/import-github-form';
import type { MineGithubFn } from '@features/studio/components/import-github-form';
import { draftOf, keepDraft, noteImport } from '@features/studio/components/import-memory';
import {
  CredentialCards,
  Note,
  ProjectCard,
  RoleCard,
} from '@features/studio/components/import-parts';
import { useImportWriters } from '@features/studio/components/import-writers';
import { EmptyState, detailColumn, useOnePress } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import type { Role } from '@repo/bank/contract/bank';
import { readImport } from '@repo/bank/contract/import';
import type { ImportBlock } from '@repo/bank/contract/import';
import {
  defaultTicks,
  previewChanged,
  previewImport,
  roleKey,
  setTick,
} from '@repo/bank/contract/import-plan';
import type {
  BankCredentials,
  ImportPreview,
  ImportTarget,
  Ticks,
} from '@repo/bank/contract/import-plan';
import { runImport } from '@repo/bank/contract/import-run';
import { countsLabel, importSteps } from '@repo/bank/contract/import-steps';
import type { ImportStep } from '@repo/bank/contract/import-steps';
import type { BankTree } from '@repo/bank/contract/tree';
import { useBank, useCredentials } from '@repo/bank/ui/use-bank';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import { useRef, useState } from 'react';
import { View } from 'react-native';

/** What the last Check found: the text it read, and its preview or its one problem. */
type Check =
  | {
      readonly text: string;
      readonly block: ImportBlock;
      readonly preview: ImportPreview;
      /** The bank changed since the check, so this preview was built again and Add waits for the owner. */
      readonly changed: boolean;
    }
  | { readonly text: string; readonly problem: string };

/**
 * The role that an Add opens: the new role when it went in, or the role in
 * the bank that the projects went to, or '' for the bank.
 */
function placeAfter(
  preview: ImportPreview,
  steps: ReadonlyArray<ImportStep>,
  failed: ReadonlySet<string>,
): string {
  const roleStep = steps.find((step) => step.key === roleKey);
  if (roleStep) {
    return failed.has(roleKey) ? '' : roleStep.id;
  }
  return preview.home?.id ?? '';
}

/**
 * The preview of a checked block: what the screen leaves out, then the role,
 * each project with its technologies and facts, and each school and
 * certification, each with its tick.
 */
function Preview({
  preview,
  ticks,
  onTick,
  onAdd,
}: {
  readonly preview: ImportPreview;
  readonly ticks: Ticks;
  readonly onTick: (key: string, on: boolean) => void;
  readonly onAdd: (counts: string) => void;
}) {
  const counts = countsLabel(importSteps(preview, ticks, ''));
  const props = { preview, ticks, onTick };
  const credentials = preview.education.length + preview.certifications.length;
  return (
    <>
      {preview.ignored.map((sentence) => (
        <Note key={sentence}>{sentence}</Note>
      ))}
      {preview.role ? (
        <FormSection title="Role">
          <RoleCard {...props} />
        </FormSection>
      ) : null}
      {preview.projects.length > 0 ? (
        <FormSection title="Projects">
          {preview.projects.map((project) => (
            <ProjectCard key={project.key} project={project} {...props} />
          ))}
        </FormSection>
      ) : null}
      {credentials > 0 ? (
        <FormSection title="Education and certifications">
          <CredentialCards {...props} />
        </FormSection>
      ) : null}
      <View className="gap-2 border-t border-line pt-6">
        <Button
          variant="primary"
          className="self-start"
          disabled={counts === ''}
          onPress={() => onAdd(counts)}
        >
          {counts ? `Add ${counts}` : 'Tick something to add'}
        </Button>
        <Note tone="subtle">
          Nothing is reworded. You can edit every line in the studio afterwards.
        </Note>
      </View>
    </>
  );
}

/** What the import screen says when the role that the text was pasted for is gone. */
const lostRoleNote =
  "The role you pasted this for is no longer in your bank, so it imports into the bank. Check it again: the block's own role goes in, or matches one you have.";

const footer = <AgentFooter placeholder="Tell the studio about your work…" />;

/** The import of a role that is not in the bank: it says so, and offers the import into the bank. */
function MissingRole() {
  const { Link, PlaceScreen } = useStudioRouter();
  return (
    <PlaceScreen
      title="Role not found"
      back={{ label: 'Knowledge bank', href: studioPaths.bank }}
      scrollKey="import-missing"
      footer={footer}
    >
      <EmptyState
        title="This role is not in your bank"
        body="The link may be old, or the role was deleted. Import from the knowledge bank instead."
        action={
          <Link href={studioPaths.importWork} replace>
            <Button size="compact">Import into the bank</Button>
          </Link>
        }
      />
    </PlaceScreen>
  );
}

/** The title, the back link, the intro and the address of the import screen, on the bank or on a role. */
function framingOf(home: Role | undefined) {
  if (!home) {
    return {
      title: 'Import work',
      back: { label: 'Knowledge bank', href: studioPaths.bank },
      intro:
        'Paste a bank-import block, as your mining agent wrote it. The studio adds the role, its projects, facts and technologies, and any schools and certifications, exactly as written.',
      again: studioPaths.importWork,
    } as const;
  }
  const employer = home.employer.trim();
  return {
    title: `Import into ${employer || 'this role'}`,
    back: { label: employer || 'Role', href: studioPaths.role(home.id) },
    intro:
      'Paste a bank-import block. Its projects, with their facts and technologies, go to this role exactly as written.',
    again: studioPaths.importToRole(home.id),
  };
}

/** Derives the current check state, parsed preview and error for the active text. */
function checkViewOf(check: Check | null, text: string) {
  const current = check && check.text === text ? check : null;
  const checked = current && 'preview' in current ? current : undefined;
  return {
    current,
    checked,
    preview: checked?.preview,
    error: current && 'problem' in current ? current.problem : undefined,
  };
}

/** The paste, the check and the preview of an import into the bank, or into `home`. */
function ImportForm({
  tree,
  credentials,
  home,
  lostRole,
  onMine,
}: {
  readonly tree: BankTree;
  /** The owner's schools and certifications, so those of the block that the bank holds start unticked. */
  readonly credentials: BankCredentials;
  readonly home: Role | undefined;
  /** The ID of a role that the text was pasted for and that is gone, so the text goes to the bank. */
  readonly lostRole?: string;
  /** Optional GitHub repository miner wired by the Studio app. */
  readonly onMine?: MineGithubFn;
}) {
  const { PlaceScreen, navigate } = useStudioRouter();
  const write = useImportWriters();
  const once = useOnePress();
  const draftKey = home?.id ?? lostRole ?? '';
  const [text, setText] = useState(() => draftOf(draftKey));
  const [draftRevision, setDraftRevision] = useState(0);
  const revisionRef = useRef(0);
  const [check, setCheck] = useState<Check | null>(null);
  const [ticks, setTicks] = useState<Ticks>(new Set());
  const framing = framingOf(home);
  const { title, back, intro } = framing;
  const again = lostRole ? studioPaths.importToRole(lostRole) : framing.again;
  const target: ImportTarget = home ? { kind: 'role', role: home } : { kind: 'bank' };
  const type = (next: string) => {
    revisionRef.current += 1;
    setDraftRevision(revisionRef.current);
    setText(next);
    keepDraft(draftKey, next);
  };
  const runWith = (candidate: string) => {
    const read = readImport(candidate);
    if (!read.ok) {
      setCheck({ text: candidate, problem: read.problem });
      return;
    }
    const preview = previewImport(read.block, tree, target, credentials);
    setCheck({ text: candidate, block: read.block, preview, changed: false });
    setTicks(defaultTicks(preview));
  };
  const run = () => runWith(text);
  const { current, checked, preview, error: checkError } = checkViewOf(check, text);
  const handleMined = (nextText: string, startedRevision: number) => {
    if (revisionRef.current !== startedRevision) {
      return false;
    }
    type(nextText);
    runWith(nextText);
    return true;
  };
  // Add builds the plan again on the bank as it is now. When the role, the
  // match, a project of the same name or what the bank holds already
  // changed, it shows the new preview and waits for another press.
  const add = (counts: string) =>
    once(() => {
      if (!checked || counts === '') {
        return;
      }
      const now = previewImport(checked.block, tree, target, credentials);
      if (previewChanged(checked.preview, now)) {
        setCheck({ ...checked, preview: now, changed: true });
        setTicks(defaultTicks(now));
        return;
      }
      const added = runImport(now, ticks, write);
      const place = placeAfter(now, added.steps, added.failed);
      noteImport({
        place,
        source: now.source,
        run: added,
        again,
      });
      navigate(place ? studioPaths.role(place) : studioPaths.bank);
    });
  return (
    <PlaceScreen
      title={title}
      back={back}
      scrollKey={`import-${draftKey}`}
      contentClassName={detailColumn}
      footer={footer}
    >
      <Text variant="caption" tone="muted" className="text-pretty">
        {intro}
      </Text>
      {lostRole ? (
        <Text variant="caption" tone="danger" role="alert" className="text-pretty">
          {lostRoleNote}
        </Text>
      ) : null}
      {onMine ? (
        <MineGithubCard
          onMine={onMine}
          draftRevision={draftRevision}
          onMined={(res, startedRevision) => handleMined(res.text, startedRevision)}
        />
      ) : null}
      <View className="gap-3">
        <TextField
          label="Bank-import block"
          hint="The JSON bare, or inside its ```bank-import fence. Cmd+Enter checks it."
          multiline
          value={text}
          error={checkError}
          onChangeText={type}
          onSubmit={run}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
        />
        <View className="flex-row flex-wrap items-center gap-3">
          <Button variant={preview ? 'quiet' : 'primary'} onPress={run}>
            Check
          </Button>
          {check && !current ? <Note>The text changed. Check it again.</Note> : null}
        </View>
      </View>
      {checked?.changed ? (
        <Text variant="caption" tone="danger" role="alert" className="text-pretty">
          Your bank changed since the check, so the preview below is new. Look at it again, then
          press Add.
        </Text>
      ) : null}
      {preview ? (
        <Preview
          preview={preview}
          ticks={ticks}
          onTick={(key, on) => setTicks(setTick(preview, ticks, key, on))}
          onAdd={add}
        />
      ) : null}
    </PlaceScreen>
  );
}

/**
 * Imports a bank-import block: the owner pastes the block that an agent
 * wrote, checks it, and sees each item with a tick, as the bank will store
 * it. An item with a problem shows the problem and cannot be ticked; the
 * owner fixes the text and checks again. "Add" runs the bank's commands for
 * the ticked items, word for word, and opens the role, or the bank, with a
 * report of what went in. On the bank it adds a whole role, or projects of
 * no employer, with schools and certifications. With `roleId` it adds the
 * projects of the block to that role. When that role is gone, the text
 * pasted for it opens as an import into the bank. The pasted text stays
 * while the session lasts.
 */
export function BankImportScreen({
  roleId,
  onMine,
}: {
  readonly roleId?: string;
  readonly onMine?: MineGithubFn;
}) {
  const tree = useBank();
  const credentials = useCredentials();
  if (!roleId) {
    return (
      <ImportForm
        key="bank"
        tree={tree}
        credentials={credentials}
        home={undefined}
        onMine={onMine}
      />
    );
  }
  const home = tree.roles.find((node) => node.role.id === roleId)?.role;
  if (home) {
    return (
      <ImportForm key={home.id} tree={tree} credentials={credentials} home={home} onMine={onMine} />
    );
  }
  // The role is gone. Text pasted for it is not lost: it opens as an import into the bank.
  return draftOf(roleId) === '' ? (
    <MissingRole />
  ) : (
    <ImportForm
      key={`lost-${roleId}`}
      tree={tree}
      credentials={credentials}
      home={undefined}
      lostRole={roleId}
      onMine={onMine}
    />
  );
}
