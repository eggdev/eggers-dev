import { Button } from '@repo/design-system/ui/button';
import { List, ListHeader, ListItem, ListNote } from '@repo/design-system/ui/list';
import { Nav, NavItem } from '@repo/design-system/ui/nav';
import { Text } from '@repo/design-system/ui/text';
import { useState } from 'react';
import { View } from 'react-native';

import { Fit } from '@/lib/proposals/app-shell-chat';
import type { Studio } from '@/lib/proposals/app-shell-chat';
import { profileRows, roles } from '@/lib/proposals/app-shell-data';
import type { Place } from '@/lib/proposals/app-shell-data';

/**
 * The places other than Home, shared by each direction of the app shell
 * proposal. Each direction draws its own frame and title around them.
 */

export const placeLabels: Record<Place, string> = {
  home: 'Home',
  bank: 'Knowledge bank',
  jobs: 'Jobs',
  profile: 'Profile',
};

export const placeOrder: ReadonlyArray<Place> = ['home', 'bank', 'jobs', 'profile'];

function Bank({ studio }: { readonly studio: Studio }) {
  const projects = roles.flatMap((role) => role.projects).length;
  return (
    <View className="gap-6">
      <ListNote>
        {roles.length} roles, {projects} projects and {studio.factTotal} facts. Each project has
        four parts: Context, Action, Result and Learning.
      </ListNote>
      {studio.added.length > 0 ? (
        <View className="gap-2">
          <ListHeader>
            <Text variant="title">Added from the Home chat</Text>
          </ListHeader>
          <List aria-label="Facts added from the Home chat">
            {studio.added.map((fact, index) => (
              // The list only grows at the front, so text and place name a row.
              <ListItem key={`${index}-${fact.text}`} className="py-3">
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text>{fact.text}</Text>
                  <Text variant="caption" tone="subtle" numberOfLines={1}>
                    {fact.project}
                  </Text>
                </View>
              </ListItem>
            ))}
          </List>
        </View>
      ) : null}
      {roles.map((role) => (
        <View key={role.employer} className="gap-3">
          <ListHeader className="flex-col items-start justify-start gap-0.5 py-1">
            <Text variant="title">{role.employer}</Text>
            <Text variant="label" tone="muted" className="font-normal">
              {role.dates ? `${role.title}, ${role.dates}` : role.title}
            </Text>
          </ListHeader>
          {role.projects.map((project) => (
            <List key={project.title} aria-label={project.title}>
              <ListItem className="min-h-11 items-start gap-3 bg-surface-raised py-3">
                <Text variant="label" className="min-w-0 flex-1 font-semibold">
                  {project.title}
                </Text>
                <Text variant="caption" tone="subtle" className="shrink-0 tabular-nums">
                  {project.private ? 'Private · ' : ''}
                  {project.facts.length} facts
                </Text>
              </ListItem>
              {project.facts.map((fact) => (
                <ListItem key={fact} className="min-h-11 py-2">
                  <Text variant="label" tone="muted" className="min-w-0 flex-1 font-normal">
                    {fact}
                  </Text>
                </ListItem>
              ))}
            </List>
          ))}
        </View>
      ))}
    </View>
  );
}

const stages = ['All', 'Saved', 'Applied'] as const;

function Jobs({ studio }: { readonly studio: Studio }) {
  const [stage, setStage] = useState<(typeof stages)[number]>('All');
  const shown = stage === 'All' ? studio.jobs : studio.jobs.filter((job) => job.stage === stage);
  return (
    <View className="gap-4">
      <ListNote>
        {studio.jobs.length} jobs from 10 watched companies, best fit first. {studio.newJobs.length}{' '}
        are new since yesterday.
      </ListNote>
      <Nav variant="top" aria-label="Job stages" className="px-2">
        {stages.map((item) => (
          <NavItem
            key={item}
            label={item}
            count={String(
              item === 'All'
                ? studio.jobs.length
                : studio.jobs.filter((job) => job.stage === item).length,
            )}
            selected={item === stage}
            onPress={() => setStage(item)}
          />
        ))}
      </Nav>
      {shown.length === 0 ? (
        <View className="items-start gap-3 rounded-surface border border-line bg-surface p-4">
          <View className="gap-1">
            <Text variant="label" className="font-semibold">
              You have not applied to a job yet
            </Text>
            <Text variant="label" tone="muted" className="font-normal">
              When you apply for a job, set its stage to Applied and it shows here.
            </Text>
          </View>
          <Button size="small" onPress={() => setStage('All')}>
            Show all jobs
          </Button>
        </View>
      ) : (
        <List aria-label={`${stage} jobs`}>
          {shown.map((job) => (
            <ListItem key={job.id} className="py-3">
              <View className="min-w-0 flex-1 gap-0.5">
                <Text variant="label" numberOfLines={2}>
                  {job.title}
                </Text>
                <Text variant="caption" tone="muted" numberOfLines={1}>
                  {job.company} · {job.place}
                  {job.isNew ? ' · New' : ''}
                  {job.stage === 'Saved' ? ' · Saved' : ''}
                </Text>
              </View>
              <Fit job={job} />
            </ListItem>
          ))}
        </List>
      )}
    </View>
  );
}

function Profile() {
  return (
    <View className="gap-4">
      <ListNote>The profile is always public. An empty field stays off the public page.</ListNote>
      <List aria-label="Profile">
        {profileRows.map(([label, value]) => (
          <ListItem key={label} className="items-start py-3">
            <Text variant="label" tone="muted" className="w-24 shrink-0">
              {label}
            </Text>
            <Text
              variant="label"
              tone={value ? 'default' : 'subtle'}
              className="min-w-0 flex-1 font-normal"
            >
              {value || 'Empty, so it stays off the public page'}
            </Text>
          </ListItem>
        ))}
      </List>
    </View>
  );
}

/** The body of a place other than Home. */
export function PlaceBody({
  place,
  studio,
}: {
  readonly place: Exclude<Place, 'home'>;
  readonly studio: Studio;
}) {
  if (place === 'bank') {
    return <Bank studio={studio} />;
  }
  return place === 'jobs' ? <Jobs studio={studio} /> : <Profile />;
}
