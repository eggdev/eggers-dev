import { AgentFooter } from '@features/studio/components/agent-footer';
import { factsLabel } from '@features/studio/components/bank-parts';
import { searchBank, wordsOf } from '@features/studio/components/bank-search';
import type { BankHits, ProjectHit } from '@features/studio/components/bank-search';
import { markAdded } from '@features/studio/components/blank-records';
import { ImportReport } from '@features/studio/components/import-report';
import { EmptyState, PrivateMark, useOnePress } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { addRole } from '@repo/bank/contract/bank';
import type { Role } from '@repo/bank/contract/bank';
import { datesLabel, websiteLabel } from '@repo/bank/contract/checks';
import { isSideRole } from '@repo/bank/contract/role-kind';
import type { RoleKind } from '@repo/bank/contract/role-kind';
import { factCountOf, projectsIn } from '@repo/bank/contract/tree';
import { useBank, useCredentials } from '@repo/bank/ui/use-bank';
import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { List, ListLink } from '@repo/design-system/ui/list';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import { useStampedCommand } from '@repo/sync/ui/sync-provider';
import { useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { TextInput } from 'react-native';

/** How long the search waits after the last key before it filters. */
const searchPause = 200;

/** One project under its role: its name, its mark, its fact count, and the facts that match a search. */
function ProjectRow({ hit }: { readonly hit: ProjectHit }) {
  const { Link } = useStudioRouter();
  const name = hit.project.name.trim();
  return (
    <Link href={studioPaths.project(hit.project.id)}>
      <ListLink className="items-start pl-8 desktop:pl-10">
        <View className="min-w-0 flex-1 gap-1">
          <Text
            variant="caption"
            tone={name ? 'default' : 'muted'}
            numberOfLines={2}
            className="font-medium"
          >
            {name || 'Untitled project'}
          </Text>
          {hit.matches.slice(0, 2).map((fact) => (
            <Text key={fact.id} variant="caption" tone="muted" numberOfLines={2}>
              {fact.text}
            </Text>
          ))}
        </View>
        {hit.project.private ? <PrivateMark /> : null}
        <Text variant="caption" tone="subtle" className="w-16 shrink-0 text-right tabular-nums">
          {factsLabel(hit.facts.length)}
        </Text>
      </ListLink>
    </Link>
  );
}

/**
 * The row of a role: the employer, its website's host, the title and the
 * dates. It opens the role. The row is a link, so the host is plain text:
 * the role screen links to the site. A side project's row sits under the
 * heading of its group, one level down.
 */
function RoleRow({ role }: { readonly role: Role }) {
  const { Link } = useStudioRouter();
  const employer = role.employer.trim();
  const side = isSideRole(role);
  const host = websiteLabel(role.website ?? '');
  const details = [role.title.trim(), datesLabel(role)].filter(Boolean).join(', ');
  return (
    <Link href={studioPaths.role(role.id)}>
      <ListLink className="items-center bg-surface-raised">
        <View className="min-w-0 flex-1 gap-0.5">
          <Text
            role="heading"
            aria-level={side ? 3 : 2}
            variant="label"
            tone={employer ? 'default' : 'muted'}
            numberOfLines={2}
          >
            {employer || (side ? 'Untitled side project' : 'Untitled role')}
          </Text>
          {host ? (
            <Text variant="caption" tone="subtle" numberOfLines={1}>
              {host}
            </Text>
          ) : null}
          {details ? (
            <Text variant="caption" tone="muted" className="text-pretty">
              {details}
            </Text>
          ) : null}
        </View>
        {role.private ? <PrivateMark /> : null}
        <Icon name="chevron-right" className="text-fg-subtle" />
      </ListLink>
    </Link>
  );
}

/** "1 school" or "2 schools", and the same for certifications, or what to add. */
function credentialsSummary(schools: number, certifications: number): string {
  if (schools === 0 && certifications === 0) {
    return 'Add your schools and certifications';
  }
  const schoolsLabel = schools === 1 ? '1 school' : `${schools} schools`;
  const certificationsLabel =
    certifications === 1 ? '1 certification' : `${certifications} certifications`;
  return `${schoolsLabel} and ${certificationsLabel}`;
}

/** The row that opens the owner's schools and certifications, with how many each holds. */
function CredentialsRow() {
  const { Link } = useStudioRouter();
  const { education, certifications } = useCredentials();
  return (
    <List variant="flush" aria-label="Education and certifications">
      <Link href={studioPaths.credentials}>
        <ListLink className="items-center bg-surface-raised">
          <View className="min-w-0 flex-1 gap-0.5">
            <Text role="heading" aria-level={2} variant="label">
              Education and certifications
            </Text>
            <Text variant="caption" tone="muted" className="tabular-nums">
              {credentialsSummary(education.length, certifications.length)}
            </Text>
          </View>
          <Icon name="chevron-right" className="text-fg-subtle" />
        </ListLink>
      </Link>
    </List>
  );
}

/** A quiet row under a role with no projects. */
function NoProjects() {
  return (
    <View role="listitem" className="border-t border-line py-2.5 pr-4 pl-8 desktop:pl-10">
      <Text variant="caption" tone="subtle">
        No projects yet
      </Text>
    </View>
  );
}

/** A role and its projects, as one list. */
function RoleGroup({ hit }: { readonly hit: BankHits['roles'][number] }) {
  const fallback = isSideRole(hit.role) ? 'Untitled side project' : 'Untitled role';
  return (
    <List variant="flush" aria-label={hit.role.employer.trim() || fallback}>
      <RoleRow role={hit.role} />
      {hit.projects.map((project) => (
        <ProjectRow key={project.project.id} hit={project} />
      ))}
      {hit.projects.length === 0 ? <NoProjects /> : null}
    </List>
  );
}

/**
 * The heading of a group of the bank that holds no employer: the side
 * projects, or the projects of no employer. `item` makes it a row of the
 * list it heads, and `action` sits at its end.
 */
function GroupHeading({
  title,
  body,
  item = false,
  action,
}: {
  readonly title: string;
  readonly body: string;
  readonly item?: boolean;
  readonly action?: ReactNode;
}) {
  return (
    <View
      role={item ? 'listitem' : undefined}
      className="flex-row items-center gap-3 border-t border-line bg-surface-raised px-4 py-2 desktop:px-5"
    >
      <View className="min-w-0 flex-1 gap-0.5">
        <Text role="heading" aria-level={2} variant="label">
          {title}
        </Text>
        <Text variant="caption" tone="muted">
          {body}
        </Text>
      </View>
      {action}
    </View>
  );
}

/** "1 role", "2 side projects": a count and its noun. */
const countLabel = (count: number, noun: string) =>
  count === 1 ? `1 ${noun}` : `${count} ${noun}s`;

/**
 * The knowledge bank: each role, newest first, with its projects and their
 * fact counts, then the side projects in their own group, then the projects
 * of no employer. "Add a side project" in the heading of that group opens a
 * new role with the switch "Side project" on. With no side project yet, the
 * group shows only its heading, so the owner finds where one goes. A role opens its own screen,
 * and so does a project. The schools and the certifications have one row
 * at the end, which opens their screen. A search filters the tree on this
 * device. "Add a role" opens the new role, and "Import" beside it opens the
 * import of a block that an agent mined. After an import of projects of no
 * employer, a report says what went in.
 */
export function BankScreen() {
  const tree = useBank();
  const { Link, PlaceScreen, navigate } = useStudioRouter();
  const add = useStampedCommand(addRole);
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const field = useRef<TextInput>(null);
  const once = useOnePress();
  const search = (text: string) => {
    setQuery(text);
    if (timer.current !== null) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => setApplied(text), searchPause);
  };
  const addOne = (kind: RoleKind = 'job') =>
    once(() => {
      const input = add(kind === 'side' ? { kind } : {});
      if (input) {
        markAdded(input.id);
        navigate(studioPaths.role(input.id));
      }
    });
  // The button goes with the empty state, so the focus returns to the search.
  const clear = () => {
    search('');
    field.current?.focus();
  };
  const words = wordsOf(applied);
  const hits = searchBank(tree, words);
  const projects = projectsIn(tree);
  const empty = tree.roles.length === 0 && tree.outside.length === 0;
  const noMatch = words.length > 0 && hits.roles.length === 0 && hits.outside.length === 0;
  const jobHits = hits.roles.filter((hit) => !isSideRole(hit.role));
  const sideHits = hits.roles.filter((hit) => isSideRole(hit.role));
  const sideCount = tree.roles.filter((node) => isSideRole(node.role)).length;
  const roleCount = tree.roles.length - sideCount;
  const summary = `${[
    countLabel(roleCount, 'role'),
    ...(sideCount > 0 ? [countLabel(sideCount, 'side project')] : []),
    countLabel(projects.length, 'project'),
  ].join(', ')} and ${factsLabel(factCountOf(tree))}`;
  return (
    <PlaceScreen
      title="Knowledge bank"
      scrollKey="bank"
      action={
        <View className="flex-row items-center gap-2">
          <Link href={studioPaths.importWork}>
            <Button size="compact">Import</Button>
          </Link>
          <Button size="compact" onPress={() => addOne()}>
            <Icon name="plus" className="text-fg-muted" />
            <Text variant="caption" className="font-medium">
              Add a role
            </Text>
          </Button>
        </View>
      }
      footer={<AgentFooter placeholder="Tell the studio about your work…" />}
      contentClassName="pb-8"
    >
      <ImportReport
        place=""
        roleIds={tree.roles.map((node) => node.role.id)}
        className="mx-4 mt-4 desktop:mx-5"
      />
      {empty ? (
        <EmptyState
          title="Your knowledge bank is empty"
          body="Your work lives here as roles, projects and facts. Start with a role: the employer, your title and when you worked there."
          action={
            <Button variant="primary" size="small" onPress={() => addOne()}>
              Add your first role
            </Button>
          }
        />
      ) : (
        <>
          <View className="gap-2 px-4 pt-4 pb-3 desktop:px-5">
            <TextField
              ref={field}
              label="Search your bank"
              placeholder="Employer, title, project or fact"
              value={query}
              onChangeText={search}
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              autoCorrect={false}
              className="desktop:max-w-md"
            />
            <Text variant="caption" tone="muted" role="status" className="tabular-nums">
              {words.length > 0
                ? `${hits.count === 1 ? '1 match' : `${hits.count} matches`} for “${applied.trim()}”`
                : summary}
            </Text>
          </View>
          {noMatch ? (
            <EmptyState
              title={`Nothing in your bank matches “${applied.trim()}”`}
              body="Search looks at employers, titles, project names and facts. Try another word."
              action={
                <Button size="small" onPress={clear}>
                  Clear search
                </Button>
              }
            />
          ) : null}
          {jobHits.map((hit) => (
            <RoleGroup key={hit.role.id} hit={hit} />
          ))}
          {sideHits.length > 0 || words.length === 0 ? (
            <View role="group" aria-label="Side projects">
              <GroupHeading
                title="Side projects"
                body={
                  sideHits.length > 0
                    ? 'Your own work, apart from any employer'
                    : 'None yet. Add your own work, such as an app you built.'
                }
                action={
                  <Button size="compact" onPress={() => addOne('side')}>
                    <Icon name="plus" className="text-fg-muted" />
                    <Text variant="caption" className="font-medium">
                      Add a side project
                    </Text>
                  </Button>
                }
              />
              {sideHits.map((hit) => (
                <RoleGroup key={hit.role.id} hit={hit} />
              ))}
            </View>
          ) : null}
          {hits.outside.length > 0 ? (
            <List variant="flush" aria-label="Projects of no employer">
              <GroupHeading title="No employer" body="Projects that belong to no role" item />
              {hits.outside.map((project) => (
                <ProjectRow key={project.project.id} hit={project} />
              ))}
            </List>
          ) : null}
        </>
      )}
      {noMatch ? null : <CredentialsRow />}
    </PlaceScreen>
  );
}
