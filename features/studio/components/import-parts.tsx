import { PrivateMark } from '@features/studio/components/parts';
import { datesLabel, partsOf, websiteLabel } from '@repo/bank/contract/checks';
import type { CoachCheck } from '@repo/bank/contract/coach';
import { canTick, pickARole, roleKey } from '@repo/bank/contract/import-plan';
import type { ImportPreview, ProjectPreview, Ticks } from '@repo/bank/contract/import-plan';
import { Checkbox } from '@repo/design-system/ui/checkbox';
import { Text } from '@repo/design-system/ui/text';
import { FieldError } from '@repo/design-system/ui/text-field';
import type { ReactNode } from 'react';
import { useId } from 'react';
import { View } from 'react-native';

/*
 * The parts of the preview of an import: a tick for each item, its
 * problems, and the writing coach's hints. Each item shows as the bank will
 * store it, word for word.
 */

/** What a tick needs from the screen: the preview, its ticks, and the change of one. */
export type TickProps = {
  readonly preview: ImportPreview;
  readonly ticks: Ticks;
  readonly onTick: (key: string, on: boolean) => void;
};

/** The tick of one item of the preview, by its key. */
function ItemTick({
  item,
  label,
  strong,
  preview,
  ticks,
  onTick,
}: TickProps & { readonly item: string; readonly label: string; readonly strong?: boolean }) {
  return (
    <Checkbox
      label={label}
      emphasis={strong}
      checked={ticks.has(item)}
      disabled={!ticks.has(item) && !canTick(preview, ticks, item)}
      onCheckedChange={(on) => onTick(item, on)}
    />
  );
}

/** The problems that keep an item out, each with the error mark. */
function Problems({ problems }: { readonly problems: ReadonlyArray<string> }) {
  const id = useId();
  if (problems.length === 0) {
    return null;
  }
  return (
    <View className="gap-1">
      {problems.map((problem, index) => (
        <FieldError key={problem} id={`${id}-${index}`}>
          {problem}
        </FieldError>
      ))}
    </View>
  );
}

/** A plain note under an item, such as the question of a fact. */
export function Note({
  children,
  tone = 'muted',
}: {
  readonly children: string;
  readonly tone?: 'muted' | 'subtle';
}) {
  return (
    <Text variant="caption" tone={tone} className="text-pretty">
      {children}
    </Text>
  );
}

/** The writing coach's hints of a role or a project. They keep nothing out. */
function Hints({ hints }: { readonly hints: ReadonlyArray<CoachCheck> }) {
  if (hints.length === 0) {
    return null;
  }
  return (
    <View role="list" aria-label="Writing coach" className="gap-2">
      <Note tone="subtle">
        Writing coach. Fix these in the studio after the import, if you like.
      </Note>
      {hints.map((hint) => (
        <View key={hint.key} role="listitem" className="gap-0.5 border-l-2 border-line-strong pl-3">
          <Text variant="caption" className="font-medium text-pretty">
            {hint.problem}
          </Text>
          <Text variant="caption" tone="muted" className="text-pretty">
            {hint.fix}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** One labelled text of an item, such as a project's Context. An empty one shows nothing. */
function Part({ label, text }: { readonly label: string; readonly text: string }) {
  if (text.trim() === '') {
    return null;
  }
  return (
    <View className="gap-0.5">
      <Text variant="micro" tone="muted">
        {label}
      </Text>
      <Text variant="caption" className="text-pretty">
        {text}
      </Text>
    </View>
  );
}

/**
 * The dates of an item in words, such as "April 2019 to August 2022". Dates
 * that are not months show as written, so the owner sees what to fix.
 */
function datesText(dates: { readonly start: string; readonly end: string }): string {
  const valid = [dates.start, dates.end].every((month) => month === '' || partsOf(month));
  if (valid) {
    return datesLabel(dates);
  }
  return `${dates.start || 'No start'} to ${dates.end || 'now'}`;
}

/** A card of the preview: one item and what belongs to it. */
function Card({ children }: { readonly children: ReactNode }) {
  return (
    <View className="gap-3 rounded-surface border border-line bg-surface px-4 py-2">
      {children}
    </View>
  );
}

/** The body of an item under its tick, in line with the label. */
function Body({ children }: { readonly children: ReactNode }) {
  return <View className="gap-3 pb-2 pl-8">{children}</View>;
}

/**
 * The role of a block on the bank: a new role with its tick, or the role in
 * the bank it matched. A side project says so, and names no employer.
 */
export function RoleCard(props: TickProps) {
  const { role } = props.preview;
  if (!role) {
    return null;
  }
  const { value } = role;
  const side = value.kind === 'side';
  const details = [
    ...(side ? ['Side project'] : []),
    value.title,
    value.standardTitle,
    value.location,
    datesText(value),
    websiteLabel(value.website),
  ]
    .filter((detail) => detail.trim() !== '')
    .join(' · ');
  if (role.ambiguous.length > 0) {
    return (
      <Card>
        <View className="gap-1 py-2">
          <Text variant="label" className="font-semibold">
            {side
              ? `${role.ambiguous.length} side projects named ${value.employer.trim()} match these months`
              : `${role.ambiguous.length} roles at ${value.employer.trim()} match these months`}
          </Text>
          <FieldError id="role-ambiguous">{pickARole}</FieldError>
        </View>
      </Card>
    );
  }
  if (role.match) {
    const at = [role.match.title.trim(), datesLabel(role.match)].filter(Boolean).join(', ');
    return (
      <Card>
        <View className="gap-1 py-2">
          <Text variant="label" className="font-semibold">
            {side
              ? `Adds to your existing side project ${role.match.employer.trim()}`
              : `Adds to your existing role at ${role.match.employer.trim()}`}
          </Text>
          <Note>{`${at ? `${at}. ` : ''}The ${side ? 'side project' : 'role'} stays as it is. Its projects below go to it.`}</Note>
          {role.byOverlap ? (
            <Note>{`This block says ${datesText(value)}. Your bank keeps ${datesLabel(role.match)}.`}</Note>
          ) : null}
        </View>
      </Card>
    );
  }
  return (
    <Card>
      <ItemTick
        {...props}
        item={roleKey}
        label={value.employer.trim() || (side ? 'Side project' : 'Role')}
        strong
      />
      <Body>
        {details ? <Note>{details}</Note> : null}
        <Part label="Legal name" text={value.legalName} />
        {value.private ? <PrivateMark /> : null}
        <Problems problems={role.problems} />
        {role.problems.length === 0 ? <Hints hints={role.hints} /> : null}
      </Body>
    </Card>
  );
}

/** One project of a block: its tick, its parts and scope, and a tick for each technology and fact. */
export function ProjectCard({
  project,
  ...props
}: TickProps & { readonly project: ProjectPreview }) {
  const { value } = project;
  const scope = [value.teamSize, value.partners, value.reach]
    .filter((line) => line.trim() !== '')
    .join(' · ');
  return (
    <Card>
      <ItemTick {...props} item={project.key} label={value.name.trim() || 'Project'} strong />
      <Body>
        {project.exists ? (
          <Note>A project with this name exists. Tick it to add it anyway.</Note>
        ) : null}
        {project.blocked ? (
          <FieldError id={`${project.key}-blocked`}>{project.blocked}</FieldError>
        ) : null}
        <Problems problems={project.problems} />
        {value.private ? <PrivateMark /> : null}
        {scope ? <Note>{scope}</Note> : null}
        <Part label="Context" text={value.context} />
        <Part label="Action" text={value.action} />
        <Part label="Result" text={value.result} />
        <Part label="Learning" text={value.learning} />
        {project.problems.length === 0 ? <Hints hints={project.hints} /> : null}
        {project.technologies.length > 0 ? (
          <View role="group" aria-label={`Technologies of ${value.name.trim()}`}>
            <Text variant="micro" tone="muted">
              Technologies
            </Text>
            {project.technologies.map((technology) => (
              <View key={technology.key}>
                <ItemTick
                  {...props}
                  item={technology.key}
                  label={technology.value.name.trim() || 'No name'}
                />
                <Problems problems={technology.problems} />
              </View>
            ))}
          </View>
        ) : null}
        {project.facts.length > 0 ? (
          <View role="group" aria-label={`Facts of ${value.name.trim()}`}>
            <Text variant="micro" tone="muted">
              Facts
            </Text>
            {project.facts.map((fact) => (
              <View key={fact.key} className="pb-1">
                <ItemTick {...props} item={fact.key} label={fact.value.text.trim() || 'No text'} />
                <View className="gap-1 pl-8">
                  {fact.value.tier === 'bank+question' ? (
                    <Note>{`Question: ${fact.value.question.trim() || 'Check this fact before you add it.'}`}</Note>
                  ) : null}
                  {fact.same ? (
                    <Note>{`${fact.same.inBank ? 'Already in your bank' : 'Also earlier in this block'}: “${fact.same.text.trim()}” (${fact.same.project.trim() || 'Project'})`}</Note>
                  ) : null}
                  {fact.value.private ? <PrivateMark /> : null}
                  <Problems problems={fact.problems} />
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </Body>
    </Card>
  );
}

/** What a school or certification that the bank holds already says. */
const alreadyHeld = 'Already in your bank. Tick it to add it anyway.';

/** The schools and the certifications of a block, each with its tick. */
export function CredentialCards(props: TickProps) {
  const { education, certifications } = props.preview;
  return (
    <>
      {education.map((school) => (
        <Card key={school.key}>
          <ItemTick
            {...props}
            item={school.key}
            label={school.value.school.trim() || 'School'}
            strong
          />
          <Body>
            <Note>
              {[
                school.value.degree,
                school.value.field,
                datesText(school.value),
                school.value.honors,
              ]
                .filter((detail) => detail.trim() !== '')
                .join(' · ') || 'No degree or dates'}
            </Note>
            {school.exists ? <Note>{alreadyHeld}</Note> : null}
            {school.value.private ? <PrivateMark /> : null}
            <Problems problems={school.problems} />
          </Body>
        </Card>
      ))}
      {certifications.map((certification) => (
        <Card key={certification.key}>
          <ItemTick
            {...props}
            item={certification.key}
            label={certification.value.name.trim() || 'Certification'}
            strong
          />
          <Body>
            <Note>
              {[
                certification.value.issuer,
                certification.value.year,
                certification.value.expires ? `Expires ${certification.value.expires}` : '',
                certification.value.link,
              ]
                .filter((detail) => detail.trim() !== '')
                .join(' · ') || 'No issuer or year'}
            </Note>
            {certification.exists ? <Note>{alreadyHeld}</Note> : null}
            {certification.value.private ? <PrivateMark /> : null}
            <Problems problems={certification.problems} />
          </Body>
        </Card>
      ))}
    </>
  );
}
