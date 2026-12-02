import { AgentFooter } from '@features/studio/components/agent-footer';
import { SavedField, SaveStatus, useSaving } from '@features/studio/components/autosave';
import { FormSection, MonthField, PrivateSwitch } from '@features/studio/components/bank-parts';
import { detailColumn, useOnePress } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import {
  datesProblem,
  linkOf,
  linkProblem,
  monthProblem,
  yearProblem,
} from '@repo/bank/contract/checks';
import {
  addCertification,
  addEducation,
  deleteCertification,
  deleteEducation,
  editCertification,
  editEducation,
} from '@repo/bank/contract/credentials';
import type { Certification, Education } from '@repo/bank/contract/credentials';
import { bankLimits } from '@repo/bank/contract/limits';
import { useCredentials } from '@repo/bank/ui/use-bank';
import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { InlineConfirm } from '@repo/design-system/ui/inline-confirm';
import { Text } from '@repo/design-system/ui/text';
import { mayFocusField } from '@repo/design-system/ui/text-field';
import { useCommand, useStampedCommand } from '@repo/sync/ui/sync-provider';
import type { ReactNode, Ref } from 'react';
import { useRef, useState } from 'react';
import { View } from 'react-native';

const back = { label: 'Knowledge bank', href: studioPaths.bank } as const;

type Track = (transactionId: string) => void;

/** One entry of a list on this screen: a card with its fields, and its delete under them. */
function EntryCard({
  label,
  deleteLabel,
  question,
  onDelete,
  children,
}: {
  readonly label: string;
  readonly deleteLabel: string;
  readonly question: string;
  readonly onDelete: () => void;
  readonly children: ReactNode;
}) {
  return (
    <View
      role="group"
      aria-label={label}
      className="gap-5 rounded-surface border border-line bg-surface p-4"
    >
      {children}
      <InlineConfirm
        label={deleteLabel}
        question={question}
        className="self-start"
        onConfirm={onDelete}
      />
    </View>
  );
}

/** A button that adds one entry, at the head of its section. */
function AddButton({
  label,
  onAdd,
  ref,
}: {
  readonly label: string;
  readonly onAdd: () => void;
  readonly ref: Ref<View>;
}) {
  return (
    <Button ref={ref} size="small" onPress={onAdd}>
      <Icon name="plus" className="text-fg-muted" />
      <Text variant="label" className="ml-1.5 font-medium">
        {label}
      </Text>
    </Button>
  );
}

/**
 * One school, in the structured fields that an applicant tracking system
 * keeps: the school, the degree, the field of study, the start and the end.
 */
function SchoolCard({
  school,
  number,
  focus,
  track,
  onDeleted,
}: {
  readonly school: Education;
  readonly number: number;
  readonly focus: boolean;
  readonly track: Track;
  readonly onDeleted: () => void;
}) {
  const edit = useCommand(editEducation);
  const remove = useCommand(deleteEducation);
  const save = (change: Partial<Education>) => track(edit({ id: school.id, ...change }));
  const name = school.school.trim() || `School ${number}`;
  return (
    <EntryCard
      label={name}
      deleteLabel={`Delete ${name}`}
      question="Delete this school?"
      onDelete={() => {
        track(remove({ id: school.id }));
        onDeleted();
      }}
    >
      <SavedField
        label="School"
        hint="Its full name, such as University of Edinburgh."
        value={school.school}
        save={(text) => save({ school: text })}
        maxLength={bankLimits.school}
        autoComplete="off"
        autoCapitalize="words"
        autoFocus={mayFocusField(focus)}
      />
      <SavedField
        label="Degree"
        hint="Such as Bachelor of Science, or BSc."
        value={school.degree}
        save={(degree) => save({ degree })}
        maxLength={bankLimits.degree}
        autoComplete="off"
        autoCapitalize="words"
      />
      <SavedField
        label="Field of study"
        hint="Such as Computer Science."
        value={school.field}
        save={(field) => save({ field })}
        maxLength={bankLimits.degree}
        autoComplete="off"
        autoCapitalize="words"
      />
      <MonthField
        label="Start"
        value={school.start}
        save={(start) => save({ start })}
        problemOf={(start) => datesProblem({ start, end: school.end })}
      />
      <MonthField
        label="End"
        hint="Leave it empty while you study there."
        value={school.end}
        save={(end) => save({ end })}
        problemOf={(end) => datesProblem({ start: school.start, end })}
      />
      <SavedField
        label="Honors"
        hint="Optional, such as First-class honours."
        value={school.honors}
        save={(honors) => save({ honors })}
        maxLength={bankLimits.honors}
        autoComplete="off"
      />
      <PrivateSwitch
        record="education"
        id={school.id}
        stored={school.private}
        hint="Keeps this school off your public page. The studio still uses it."
        track={track}
      />
    </EntryCard>
  );
}

/** One certification: its name, who issued it, the year earned, an expiry and a link. */
function CertificationCard({
  certification,
  number,
  focus,
  track,
  onDeleted,
}: {
  readonly certification: Certification;
  readonly number: number;
  readonly focus: boolean;
  readonly track: Track;
  readonly onDeleted: () => void;
}) {
  const edit = useCommand(editCertification);
  const remove = useCommand(deleteCertification);
  const save = (change: Partial<Certification>) => track(edit({ id: certification.id, ...change }));
  const name = certification.name.trim() || `Certification ${number}`;
  return (
    <EntryCard
      label={name}
      deleteLabel={`Delete ${name}`}
      question="Delete this certification?"
      onDelete={() => {
        track(remove({ id: certification.id }));
        onDeleted();
      }}
    >
      <SavedField
        label="Name"
        hint="As the issuer writes it, such as AWS Certified Solutions Architect – Associate."
        value={certification.name}
        save={(text) => save({ name: text })}
        maxLength={bankLimits.certification}
        autoComplete="off"
        autoFocus={mayFocusField(focus)}
      />
      <SavedField
        label="Issuer"
        hint="Who gave it, such as Amazon Web Services."
        value={certification.issuer}
        save={(issuer) => save({ issuer })}
        maxLength={bankLimits.issuer}
        autoComplete="off"
        autoCapitalize="words"
      />
      <SavedField
        label="Year earned"
        value={certification.year}
        save={(year) => save({ year })}
        problemOf={yearProblem}
        maxLength={4}
        placeholder="Year"
        inputMode="numeric"
        keyboardType="number-pad"
        autoComplete="off"
        className="desktop:max-w-40"
      />
      <MonthField
        label="Expires"
        hint="Leave it empty when it does not expire."
        value={certification.expires}
        save={(expires) => save({ expires })}
        problemOf={monthProblem}
      />
      <SavedField
        label="Link"
        hint="Optional. The page that proves it, such as a Credly badge."
        value={certification.link}
        save={(link) => save({ link })}
        problemOf={linkProblem}
        storedOf={(text) => linkOf(text) ?? text.trim()}
        maxLength={bankLimits.website}
        inputMode="url"
        autoComplete="url"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      <PrivateSwitch
        record="certification"
        id={certification.id}
        stored={certification.private}
        hint="Keeps this certification off your public page. The studio still uses it."
        track={track}
      />
    </EntryCard>
  );
}

/**
 * The owner's schools and certifications. Each entry saves field by field,
 * as the rest of the bank does, and has its own "Private" switch and a
 * delete that asks first. A new entry opens with its first field ready. A
 * delete moves the focus to the add button of its section.
 */
export function CredentialsScreen() {
  const { education, certifications } = useCredentials();
  const { PlaceScreen } = useStudioRouter();
  const saving = useSaving();
  const addSchool = useStampedCommand(addEducation);
  const addOneCertification = useStampedCommand(addCertification);
  // One guard for each add, so a press of one never swallows a press of the other.
  const onceSchool = useOnePress();
  const onceCertification = useOnePress();
  const [added, setAdded] = useState<string | null>(null);
  const schoolButton = useRef<View>(null);
  const certificationButton = useRef<View>(null);
  return (
    <PlaceScreen
      title="Education and certifications"
      back={back}
      scrollKey="credentials"
      contentClassName={detailColumn}
      footer={<AgentFooter placeholder="Tell the studio about your work…" />}
    >
      <View className="gap-1">
        <Text variant="caption" tone="muted" className="text-pretty">
          Your schools and certifications, in the fields an applicant tracking system reads. Your
          public chat answers from them unless you mark one private.
        </Text>
        <SaveStatus pending={saving.pending} refused={saving.refused} edited={saving.edited} />
      </View>
      <FormSection
        title="Education"
        action={
          <AddButton
            ref={schoolButton}
            label="Add a school"
            onAdd={() =>
              onceSchool(() => {
                const input = addSchool({});
                if (input) {
                  setAdded(input.id);
                }
              })
            }
          />
        }
      >
        {education.length === 0 ? (
          <Text variant="caption" tone="muted" className="text-pretty">
            No schools yet. Add one with its degree and field of study.
          </Text>
        ) : (
          education.map((school, index) => (
            <SchoolCard
              key={school.id}
              school={school}
              number={index + 1}
              focus={school.id === added}
              track={saving.track}
              onDeleted={() => schoolButton.current?.focus()}
            />
          ))
        )}
      </FormSection>
      <FormSection
        title="Certifications"
        action={
          <AddButton
            ref={certificationButton}
            label="Add a certification"
            onAdd={() =>
              onceCertification(() => {
                const input = addOneCertification({});
                if (input) {
                  setAdded(input.id);
                }
              })
            }
          />
        }
      >
        {certifications.length === 0 ? (
          <Text variant="caption" tone="muted" className="text-pretty">
            No certifications yet. Add one with its issuer and the year you earned it.
          </Text>
        ) : (
          certifications.map((certification, index) => (
            <CertificationCard
              key={certification.id}
              certification={certification}
              number={index + 1}
              focus={certification.id === added}
              track={saving.track}
              onDeleted={() => certificationButton.current?.focus()}
            />
          ))
        )}
      </FormSection>
    </PlaceScreen>
  );
}
