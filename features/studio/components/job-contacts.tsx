import { SavedField } from '@features/studio/components/autosave';
import { FormSection } from '@features/studio/components/bank-parts';
import { dateProblem, dateText, timeOfDate } from '@features/studio/components/job-application';
import { AddContactForm, isKind, kindOptions } from '@features/studio/components/job-contact-form';
import { dayLabel } from '@features/studio/components/job-parts';
import { externalLink } from '@features/studio/components/parts';
import { useStudioRouter, webAddressOf } from '@features/studio/components/studio-router';
import { Button } from '@repo/design-system/ui/button';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { Icon } from '@repo/design-system/ui/icon';
import { InlineConfirm } from '@repo/design-system/ui/inline-confirm';
import { Select } from '@repo/design-system/ui/select';
import { Text } from '@repo/design-system/ui/text';
import {
  applicationLimits,
  contactKindLabels,
  editContact,
  emailProblem,
  profileProblem,
  removeContact,
} from '@repo/jobs/contract/applications';
import type { Contact } from '@repo/jobs/contract/applications';
import { useContacts } from '@repo/jobs/ui/use-jobs';
import { useCommand } from '@repo/sync/ui/sync-provider';
import { useId, useState } from 'react';
import { View } from 'react-native';

/*
 * The people at the company about one job: recruiters, the hiring manager,
 * a referral. Each one has a way to reach them, notes and the day the owner
 * last wrote to them. "Add a contact" opens a short form; a contact edits in
 * place, and removing one asks first.
 */

/** The fields of a contact, each saving itself, as the owner edits one in place. */
function ContactFields({
  contact,
  track,
}: {
  readonly contact: Contact;
  readonly track: (transactionId: string) => void;
}) {
  const edit = useCommand(editContact);
  const kindId = useId();
  const save = (change: Omit<Parameters<typeof edit>[0], 'id'>) =>
    track(edit({ id: contact.id, ...change }));
  return (
    <View className="gap-4">
      <SavedField
        label="Contact name"
        value={contact.name}
        problemOf={(text) => (text.trim() === '' ? 'Type the name of the contact.' : undefined)}
        save={(name) => save({ name })}
        maxLength={applicationLimits.name}
        autoComplete="off"
      />
      <View className="gap-1.5">
        <FieldLabel htmlFor={kindId}>Kind</FieldLabel>
        <Select
          id={kindId}
          value={contact.kind}
          options={kindOptions}
          className="self-start"
          onChange={(kind) => {
            if (isKind(kind)) {
              save({ kind });
            }
          }}
        />
      </View>
      <SavedField
        label="Contact email"
        value={contact.email}
        problemOf={emailProblem}
        save={(email) => save({ email })}
        maxLength={applicationLimits.email}
        inputMode="email"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="off"
      />
      <SavedField
        label="Profile link"
        value={contact.profileUrl}
        problemOf={profileProblem}
        save={(profileUrl) => save({ profileUrl })}
        maxLength={applicationLimits.link}
        inputMode="url"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        autoComplete="off"
      />
      <SavedField
        label="Last contacted"
        hint="A date, such as 2026-12-08."
        value={dateText(contact.lastContactedAt)}
        problemOf={dateProblem}
        save={(text) =>
          save({ lastContactedAt: text.trim() === '' ? '' : (timeOfDate(text) ?? '') })
        }
        inputMode="numeric"
        autoComplete="off"
      />
      <SavedField
        label="Notes about them"
        multiline
        value={contact.notes}
        save={(notes) => save({ notes })}
        maxLength={applicationLimits.contactNotes}
        autoComplete="off"
      />
    </View>
  );
}

/** One contact: who, how to reach them, when the owner last wrote, and its actions. */
function ContactRow({
  contact,
  track,
}: {
  readonly contact: Contact;
  readonly track: (transactionId: string) => void;
}) {
  const { ExternalLink } = useStudioRouter();
  const edit = useCommand(editContact);
  const remove = useCommand(removeContact);
  const [editing, setEditing] = useState(false);
  const profile = webAddressOf(contact.profileUrl);
  return (
    <View role="listitem" className="gap-3 border-b border-line pb-4">
      <View className="gap-0.5">
        <Text variant="label">{contact.name}</Text>
        <Text variant="caption" tone="muted">
          {[
            contactKindLabels[contact.kind],
            contact.lastContactedAt
              ? `Last contacted ${dayLabel(contact.lastContactedAt)}`
              : 'Not contacted yet',
          ].join(' · ')}
        </Text>
      </View>
      {contact.email ? (
        <Text variant="caption" selectable>
          {contact.email}
        </Text>
      ) : null}
      {profile ? (
        <ExternalLink href={profile} className={externalLink}>
          Open their profile
          <Icon name="arrow-up-right" className="text-fg-muted" />
        </ExternalLink>
      ) : null}
      {contact.notes && !editing ? (
        <Text variant="caption" tone="muted" className="text-pretty whitespace-pre-line">
          {contact.notes}
        </Text>
      ) : null}
      {editing ? <ContactFields contact={contact} track={track} /> : null}
      <View className="flex-row flex-wrap items-center gap-2">
        <Button size="small" onPress={() => track(edit({ id: contact.id, contactedNow: true }))}>
          Contacted today
        </Button>
        <Button
          size="small"
          aria-expanded={editing}
          aria-label={`${editing ? 'Done editing' : 'Edit'} ${contact.name}`}
          onPress={() => setEditing(!editing)}
        >
          {editing ? 'Done' : 'Edit'}
        </Button>
        <InlineConfirm
          label={`Remove ${contact.name}`}
          question={`Remove ${contact.name} from this job?`}
          confirmLabel="Remove"
          onConfirm={() => track(remove({ id: contact.id }))}
        />
      </View>
    </View>
  );
}

/** The contacts of a job, with "Add a contact". */
export function ContactsPanel({
  jobId,
  track,
}: {
  readonly jobId: string;
  readonly track: (transactionId: string) => void;
}) {
  const contacts = useContacts(jobId);
  const [adding, setAdding] = useState(false);
  return (
    <FormSection
      title="Contacts"
      action={
        adding ? undefined : (
          <Button size="compact" onPress={() => setAdding(true)}>
            <Icon name="plus" className="text-fg-muted" />
            <Text variant="caption" className="font-medium">
              Add a contact
            </Text>
          </Button>
        )
      }
    >
      {contacts.length === 0 && !adding ? (
        <Text variant="caption" tone="muted" className="-mt-2 text-pretty">
          Keep the recruiter, the hiring manager or the person who referred you here, with the day
          you last wrote to them.
        </Text>
      ) : null}
      {contacts.length > 0 ? (
        <View role="list" className="gap-4">
          {contacts.map((contact) => (
            <ContactRow key={contact.id} contact={contact} track={track} />
          ))}
        </View>
      ) : null}
      {adding ? <AddContactForm jobId={jobId} done={() => setAdding(false)} track={track} /> : null}
    </FormSection>
  );
}
