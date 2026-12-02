import { dateProblem, timeOfDate } from '@features/studio/components/job-application';
import { useOnePress } from '@features/studio/components/parts';
import { Button } from '@repo/design-system/ui/button';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { Select } from '@repo/design-system/ui/select';
import { TextField, mayFocusField } from '@repo/design-system/ui/text-field';
import {
  addContact,
  applicationLimits,
  contactKindLabels,
  contactKinds,
  emailProblem,
  profileProblem,
} from '@repo/jobs/contract/applications';
import type { ContactKind } from '@repo/jobs/contract/applications';
import { useCommand } from '@repo/sync/ui/sync-provider';
import { useId, useRef, useState } from 'react';
import { View } from 'react-native';
import type { TextInput } from 'react-native';

/** The kinds of a contact as the choices of a select. */
export const kindOptions = contactKinds.map((kind) => ({
  value: kind,
  label: contactKindLabels[kind],
}));

export const isKind = (value: string): value is ContactKind =>
  contactKinds.some((kind) => kind === value);

type Draft = {
  readonly name: string;
  readonly kind: ContactKind;
  readonly email: string;
  readonly profileUrl: string;
  readonly notes: string;
  readonly lastContacted: string;
};

const emptyDraft: Draft = {
  name: '',
  kind: 'recruiter',
  email: '',
  profileUrl: '',
  notes: '',
  lastContacted: '',
};

type Problems = {
  readonly name?: string;
  readonly email?: string;
  readonly profileUrl?: string;
  readonly lastContacted?: string;
};

function problemsOf(draft: Draft): Problems {
  return {
    name: draft.name.trim() === '' ? 'Type the name of the contact.' : undefined,
    email: emailProblem(draft.email),
    profileUrl: profileProblem(draft.profileUrl),
    lastContacted: dateProblem(draft.lastContacted),
  };
}

/**
 * The form of a new contact. Enter in a field adds it, and Cmd+Enter or
 * Ctrl+Enter in the notes. An error shows after a press of "Add contact",
 * next to its field, which takes the focus. A second press in a row adds
 * nothing.
 */
export function AddContactForm({
  jobId,
  done,
  track,
}: {
  readonly jobId: string;
  readonly done: () => void;
  readonly track: (transactionId: string) => void;
}) {
  const add = useCommand(addContact);
  const once = useOnePress();
  const kindId = useId();
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [flagged, setFlagged] = useState(false);
  const nameField = useRef<TextInput>(null);
  const emailField = useRef<TextInput>(null);
  const profileField = useRef<TextInput>(null);
  const contactedField = useRef<TextInput>(null);
  const problems = problemsOf(draft);
  const shown: Problems = flagged ? problems : {};
  const set = (field: keyof Draft) => (text: string) => setDraft({ ...draft, [field]: text });
  const submit = () => {
    const first = [
      { problem: problems.name, field: nameField },
      { problem: problems.email, field: emailField },
      { problem: problems.profileUrl, field: profileField },
      { problem: problems.lastContacted, field: contactedField },
    ].find((item) => item.problem !== undefined);
    if (first) {
      setFlagged(true);
      first.field.current?.focus();
      return;
    }
    once(() => {
      track(
        add({
          jobId,
          name: draft.name.trim(),
          kind: draft.kind,
          email: draft.email.trim(),
          profileUrl: draft.profileUrl.trim(),
          notes: draft.notes.trim(),
          lastContactedAt: draft.lastContacted.trim()
            ? (timeOfDate(draft.lastContacted) ?? '')
            : '',
        }),
      );
      setDraft(emptyDraft);
      setFlagged(false);
      done();
    });
  };
  return (
    <View className="gap-5 rounded-surface border border-line bg-surface-raised p-4">
      <TextField
        ref={nameField}
        label="Contact name"
        value={draft.name}
        error={shown.name}
        onChangeText={set('name')}
        onSubmit={submit}
        maxLength={applicationLimits.name}
        autoComplete="off"
        autoFocus={mayFocusField(true)}
      />
      <View className="gap-1.5">
        <FieldLabel htmlFor={kindId}>Kind</FieldLabel>
        <Select
          id={kindId}
          value={draft.kind}
          options={kindOptions}
          className="self-start"
          onChange={(kind) => {
            if (isKind(kind)) {
              setDraft({ ...draft, kind });
            }
          }}
        />
      </View>
      <TextField
        ref={emailField}
        label="Contact email"
        hint="Optional."
        value={draft.email}
        error={shown.email}
        onChangeText={set('email')}
        onSubmit={submit}
        maxLength={applicationLimits.email}
        inputMode="email"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="off"
      />
      <TextField
        ref={profileField}
        label="Profile link"
        hint="Optional, such as their LinkedIn page."
        value={draft.profileUrl}
        error={shown.profileUrl}
        onChangeText={set('profileUrl')}
        onSubmit={submit}
        maxLength={applicationLimits.link}
        inputMode="url"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="off"
      />
      <TextField
        ref={contactedField}
        label="Last contacted"
        hint="Optional. A date, such as 2026-12-08."
        value={draft.lastContacted}
        error={shown.lastContacted}
        onChangeText={set('lastContacted')}
        onSubmit={submit}
        inputMode="numeric"
        autoComplete="off"
      />
      <TextField
        label="Notes about them"
        hint="Optional."
        multiline
        value={draft.notes}
        onChangeText={set('notes')}
        onSubmit={submit}
        maxLength={applicationLimits.contactNotes}
        autoComplete="off"
      />
      <View className="flex-row flex-wrap gap-2">
        <Button variant="primary" size="small" onPress={submit}>
          Add contact
        </Button>
        <Button size="small" onPress={done}>
          Cancel
        </Button>
      </View>
    </View>
  );
}
