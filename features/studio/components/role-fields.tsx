import { FieldEdit, SavedField } from '@features/studio/components/autosave';
import { MonthField } from '@features/studio/components/bank-parts';
import { externalLink } from '@features/studio/components/parts';
import { useStudioRouter, webAddressOf } from '@features/studio/components/studio-router';
import type { Role } from '@repo/bank/contract/bank';
import {
  datesProblem,
  roleWebsiteOf,
  roleWebsiteProblem,
  websiteLabel,
} from '@repo/bank/contract/checks';
import { bankLimits } from '@repo/bank/contract/limits';
import { isSideRole, roleKindOf } from '@repo/bank/contract/role-kind';
import { cn } from '@repo/design-system/ui/cn';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { Icon } from '@repo/design-system/ui/icon';
import { Select } from '@repo/design-system/ui/select';
import { Switch } from '@repo/design-system/ui/switch';
import { Text } from '@repo/design-system/ui/text';
import { use, useId, useState } from 'react';
import { View } from 'react-native';

type ResumeRole = NonNullable<Role['resumeRole']>;

const resumeRoleOptions: ReadonlyArray<{ readonly value: ResumeRole; readonly label: string }> = [
  { value: '', label: 'Automatic' },
  { value: 'primary', label: 'Primary (4–5 bullets)' },
  { value: 'concurrent', label: 'Concurrent (3–4 bullets)' },
  { value: 'early', label: 'Earlier (1 bullet)' },
  { value: 'omit', label: 'Leave off resumes' },
];

/*
 * The fields of a role on its screen. The switch "Side project" makes the
 * role a side project of the owner's own: "Employer" reads "Name", "Title"
 * reads "Your part", and the legal name, the standard title and the
 * location, which only an employer has, go away.
 */

/** The edit of one role: the fields that change. */
export type RoleEdit = Partial<
  Pick<
    Role,
    | 'kind'
    | 'employer'
    | 'website'
    | 'title'
    | 'standardTitle'
    | 'location'
    | 'legalName'
    | 'start'
    | 'end'
    | 'resumeRole'
  >
>;

/** The hint under the end month while it is empty, or none. */
function endHintOf(role: Role, side: boolean): string | undefined {
  if (role.end !== '') {
    return undefined;
  }
  return side
    ? 'Choose the month it ended. Until you do, it reads as one you still work on.'
    : 'Choose the month you left. Until you do, the role reads as one you hold now.';
}

/**
 * The dates of a role: the start, whether the owner works there now, and the
 * end. Turning "I work here now" off shows the end, and saves nothing until
 * the owner picks a month: until then the role still reads as held now. A
 * side project asks whether the owner still works on it.
 */
function Dates({ role, save }: { readonly role: Role; readonly save: (edit: RoleEdit) => void }) {
  const [leaving, setLeaving] = useState(false);
  const edited = use(FieldEdit);
  const current = role.end === '' && !leaving;
  const side = isSideRole(role);
  return (
    <>
      <MonthField
        label="Start"
        value={role.start}
        save={(start) => save({ start })}
        problemOf={(start) => datesProblem({ start, end: role.end })}
      />
      <Switch
        label={side ? 'I still work on it' : 'I work here now'}
        hint={side ? 'On means the side project has no end.' : 'On means the role has no end.'}
        checked={current}
        onCheckedChange={(now) => {
          edited?.();
          setLeaving(!now);
          if (now && role.end !== '') {
            save({ end: '' });
          }
        }}
      />
      {current ? null : (
        <MonthField
          label="End"
          hint={endHintOf(role, side)}
          value={role.end}
          save={(end) => save({ end })}
          problemOf={(end) => datesProblem({ start: role.start, end })}
        />
      )}
    </>
  );
}

/**
 * The employer's website, or a side project's public link: a field that
 * takes a bare domain or a whole link, and a link to the saved site that
 * opens a new tab. A job saves the origin; a side project saves the whole
 * link, path and query too, such as the page of an app in a store.
 * While the owner types, the link keeps the site it had when the edit
 * began, and it follows the store once the field shows the store again. So
 * the link changes when the owner leaves the field, not mid-word, and the
 * fields under it do not move while the owner types.
 */
function Website({ role, save }: { readonly role: Role; readonly save: (edit: RoleEdit) => void }) {
  const { ExternalLink } = useStudioRouter();
  const stored = role.website ?? '';
  const [atEditStart, setAtEditStart] = useState<string | null>(null);
  const linked = atEditStart ?? stored;
  const href = webAddressOf(linked);
  const kind = roleKindOf(role);
  return (
    <View className="gap-1">
      <SavedField
        label="Website"
        hint={
          isSideRole(role)
            ? 'Its public link, such as an app store page or its own site.'
            : "The employer's site, such as nba.com."
        }
        value={stored}
        save={(website) => save({ website })}
        onDraft={(text) => setAtEditStart((before) => (text === null ? null : (before ?? stored)))}
        problemOf={(text) => roleWebsiteProblem(text, kind)}
        storedOf={(text) => roleWebsiteOf(text, kind) ?? text.trim()}
        maxLength={bankLimits.website}
        inputMode="url"
        autoComplete="url"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      {href ? (
        <ExternalLink href={href} className={cn(externalLink, 'self-start')}>
          {websiteLabel(linked)}
          <Icon name="arrow-up-right" className="text-fg-muted" />
        </ExternalLink>
      ) : null}
    </View>
  );
}

function ResumeRoleField({
  value,
  save,
}: {
  readonly value: ResumeRole;
  readonly save: (edit: RoleEdit) => void;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const edited = use(FieldEdit);
  return (
    <View className="gap-1.5">
      <FieldLabel htmlFor={id}>On resumes</FieldLabel>
      <Text variant="caption" tone="subtle" id={hintId}>
        How much room this role gets on a resume. Automatic decides from its dates.
      </Text>
      <Select
        id={id}
        value={value}
        options={resumeRoleOptions}
        aria-describedby={hintId}
        onChange={(next) => {
          const picked = resumeRoleOptions.find((option) => option.value === next);
          if (picked) {
            edited?.();
            save({ resumeRole: picked.value });
          }
        }}
      />
    </View>
  );
}

/**
 * The fields of a role, each saving on its own: the switch "Side project",
 * the employer or the name, the website, the legal name, the title or the
 * owner's part, the standard title, the location, the resume weight and the dates.
 */
export function RoleFields({
  role,
  save,
  autoFocus,
}: {
  readonly role: Role;
  readonly save: (edit: RoleEdit) => void;
  readonly autoFocus: boolean;
}) {
  const side = isSideRole(role);
  return (
    <>
      <Switch
        label="Side project"
        hint="On for your own work outside any employer. A resume lists it under Projects, never as an employer."
        checked={side}
        onCheckedChange={(on) => save({ kind: on ? 'side' : 'job' })}
      />
      <SavedField
        label={side ? 'Name' : 'Employer'}
        hint={side ? 'The name of the side project, such as Basketball.' : undefined}
        value={role.employer}
        save={(employer) => save({ employer })}
        maxLength={bankLimits.employer}
        autoComplete={side ? 'off' : 'organization'}
        autoCapitalize="words"
        autoCorrect={false}
        spellCheck={false}
        autoFocus={autoFocus}
      />
      <Website role={role} save={save} />
      {side ? null : (
        <SavedField
          label="Legal name"
          hint="The employer's name on a resume, such as Acme, Inc. Leave it empty to use the employer."
          value={role.legalName ?? ''}
          save={(legalName) => save({ legalName })}
          maxLength={bankLimits.employer}
          autoComplete="off"
          autoCapitalize="words"
          autoCorrect={false}
          spellCheck={false}
        />
      )}
      <SavedField
        label={side ? 'Your part' : 'Title'}
        hint={
          side
            ? 'What you do on it, such as Creator.'
            : 'Your title there, such as Member of Technical Staff.'
        }
        value={role.title}
        save={(title) => save({ title })}
        maxLength={bankLimits.title}
        autoComplete={side ? 'off' : 'organization-title'}
      />
      {side ? null : (
        <>
          <SavedField
            label="Standard title"
            hint="The title other companies use for the same work, such as Senior Software Engineer. Recruiters' parsers match on it."
            value={role.standardTitle ?? ''}
            save={(standardTitle) => save({ standardTitle })}
            maxLength={bankLimits.title}
            autoComplete="off"
            autoCapitalize="words"
          />
          <SavedField
            label="Location"
            hint="Where you worked: a city and region, such as Berlin, Germany, or Remote."
            value={role.location ?? ''}
            save={(location) => save({ location })}
            maxLength={bankLimits.location}
            autoComplete="off"
            autoCapitalize="words"
          />
          <ResumeRoleField value={role.resumeRole ?? ''} save={save} />
        </>
      )}
      <Dates role={role} save={save} />
    </>
  );
}
