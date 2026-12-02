import { AgentFooter } from '@features/studio/components/agent-footer';
import { FormSection } from '@features/studio/components/bank-parts';
import {
  CredentialCards,
  Note,
  ProjectCard,
  RoleCard,
} from '@features/studio/components/import-parts';
import { draftOf, keepDraft, noteImport } from '@features/studio/components/import-report';
import { EmptyState, detailColumn, useOnePress } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { addFact, addProject, addRole, markPrivate } from '@repo/bank/contract/bank';
import type { Role } from '@repo/bank/contract/bank';
import { addCertification, addEducation } from '@repo/bank/contract/credentials';
import { readImport } from '@repo/bank/contract/import';
import { defaultTicks, previewImport, roleKey, setTick } from '@repo/bank/contract/import-plan';
import type { ImportPreview, ImportTarget, Ticks } from '@repo/bank/contract/import-plan';
import { countsLabel, importSteps, runImport } from '@repo/bank/contract/import-steps';
import type { ImportStep, ImportWriters } from '@repo/bank/contract/import-steps';
import { addTechnology } from '@repo/bank/contract/technology-commands';
import type { BankTree } from '@repo/bank/contract/tree';
import { useBank } from '@repo/bank/ui/use-bank';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import { useCommand, useStampedCommand } from '@repo/sync/ui/sync-provider';
import { useState } from 'react';
import { View } from 'react-native';

/** What the last Check found: the text it read, and its preview or its one problem. */
type Check =
  | { readonly text: string; readonly preview: ImportPreview }
  | { readonly text: string; readonly problem: string };

/** The commands of an Add, run as the owner through the sync engine, as the forms run them. */
function useWriters(): ImportWriters {
  const role = useStampedCommand(addRole);
  const project = useStampedCommand(addProject);
  const fact = useStampedCommand(addFact);
  const technology = useStampedCommand(addTechnology);
  const education = useStampedCommand(addEducation);
  const certification = useStampedCommand(addCertification);
  const mark = useCommand(markPrivate);
  return { role, project, fact, technology, education, certification, markPrivate: mark };
}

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

/** The paste, the check and the preview of an import into the bank, or into `home`. */
function ImportForm({ tree, home }: { readonly tree: BankTree; readonly home: Role | undefined }) {
  const { PlaceScreen, navigate } = useStudioRouter();
  const write = useWriters();
  const once = useOnePress();
  const draftKey = home?.id ?? '';
  const [text, setText] = useState(() => draftOf(draftKey));
  const [check, setCheck] = useState<Check | null>(null);
  const [ticks, setTicks] = useState<Ticks>(new Set());
  const back = home
    ? { label: home.employer.trim() || 'Role', href: studioPaths.role(home.id) }
    : { label: 'Knowledge bank', href: studioPaths.bank };
  const target: ImportTarget = home ? { kind: 'role', role: home } : { kind: 'bank' };
  const type = (next: string) => {
    setText(next);
    keepDraft(draftKey, next);
  };
  const run = () => {
    const read = readImport(text);
    if (!read.ok) {
      setCheck({ text, problem: read.problem });
      return;
    }
    const preview = previewImport(read.block, tree, target);
    setCheck({ text, preview });
    setTicks(defaultTicks(preview));
  };
  const current = check && check.text === text ? check : null;
  const preview = current && 'preview' in current ? current.preview : undefined;
  const add = (checked: ImportPreview, counts: string) =>
    once(() => {
      if (counts === '') {
        return;
      }
      const { steps, failed } = runImport(checked, ticks, write);
      const place = placeAfter(checked, steps, failed);
      noteImport({
        place,
        source: checked.source,
        steps,
        again: home ? studioPaths.importToRole(home.id) : studioPaths.importWork,
      });
      navigate(place ? studioPaths.role(place) : studioPaths.bank);
    });
  return (
    <PlaceScreen
      title={home ? `Import into ${home.employer.trim() || 'this role'}` : 'Import work'}
      back={back}
      scrollKey={`import-${draftKey}`}
      contentClassName={detailColumn}
      footer={footer}
    >
      <Text variant="caption" tone="muted" className="text-pretty">
        {home
          ? 'Paste a bank-import block. Its projects, with their facts and technologies, go to this role exactly as written.'
          : 'Paste a bank-import block, as your mining agent wrote it. The studio adds the role, its projects, facts and technologies, and any schools and certifications, exactly as written.'}
      </Text>
      <View className="gap-3">
        <TextField
          label="Bank-import block"
          hint="The JSON bare, or inside its ```bank-import fence. Cmd+Enter checks it."
          multiline
          value={text}
          error={current && 'problem' in current ? current.problem : undefined}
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
      {preview ? (
        <Preview
          preview={preview}
          ticks={ticks}
          onTick={(key, on) => setTicks(setTick(preview, ticks, key, on))}
          onAdd={(counts) => add(preview, counts)}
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
 * projects of the block to that role. The pasted text stays while the
 * studio is open.
 */
export function BankImportScreen({ roleId }: { readonly roleId?: string }) {
  const tree = useBank();
  if (!roleId) {
    return <ImportForm tree={tree} home={undefined} />;
  }
  const home = tree.roles.find((node) => node.role.id === roleId)?.role;
  return home ? <ImportForm tree={tree} home={home} /> : <MissingRole />;
}
