import * as StudioGate from '@features/studio/gate';
import type { StudioDestination } from '@repo/application/ui/routes';
import type * as Routes from '@repo/application/ui/routes';
import type * as PublicChatClient from '@repo/chat/ui/public-chat-client';
import type * as StudioChatClient from '@repo/chat/ui/studio-chat-client';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import * as Typography from '@repo/design-system/ui/web/typography';
import type * as EditProfile from '@repo/profile/ui/edit-profile';
import type * as ProfileQuery from '@repo/profile/ui/profile-query';
import type * as Client from '@repo/sync/ui/client';
import type * as StudioHttp from '@repo/sync/ui/studio-http';
import { Match } from 'effect';
import { Component } from 'effect/ui';
import type { Router, View } from 'effect/ui';
import type { Html } from 'effect/ui/html';

export type StudioRequirements =
  | Client.ClientSync
  | StudioHttp.StudioHttp
  | ProfileQuery.ProfileQuery
  | EditProfile.EditProfile
  | StudioChatClient.StudioChatClient
  | PublicChatClient.PublicChatClient
  | Router.Router;

export type StudioDestinationItem = {
  readonly key: StudioDestination;
  readonly label: string;
  readonly href: string;
};

export const studioDestinations: ReadonlyArray<StudioDestinationItem> = [
  { key: 'home', label: 'Home', href: StudioGate.studioPaths.home },
  { key: 'jobs', label: 'Jobs', href: StudioGate.studioPaths.jobs },
  { key: 'companies', label: 'Companies', href: StudioGate.studioPaths.companies },
  { key: 'bank', label: 'Bank', href: StudioGate.studioPaths.bank },
  { key: 'writing', label: 'Writing', href: StudioGate.studioPaths.writing },
  { key: 'profile', label: 'Profile', href: StudioGate.studioPaths.profile },
];

const LazyHome = Component.lazy('HomeScreen', async () => {
  const mod = await import('@features/studio/web/home');
  return mod.HomeScreen;
});
const LazyVisitors = Component.lazy('VisitorsScreen', async () => {
  const mod = await import('@features/studio/web/visitors');
  return mod.VisitorsScreen;
});
const LazyJobs = Component.lazy('JobsScreen', async () => {
  const mod = await import('@features/studio/web/jobs');
  return mod.JobsScreen;
});
const LazyJob = Component.lazy('JobScreen', async () => {
  const mod = await import('@features/studio/web/job');
  return mod.JobScreen;
});
const LazyJobAdd = Component.lazy('JobAddScreen', async () => {
  const mod = await import('@features/studio/web/job-add');
  return mod.JobAddScreen;
});
const LazyApplications = Component.lazy('ApplicationsScreen', async () => {
  const mod = await import('@features/studio/web/applications');
  return mod.ApplicationsScreen;
});
const LazyWatching = Component.lazy('WatchingScreen', async () => {
  const mod = await import('@features/studio/web/watching');
  return mod.WatchingScreen;
});
const LazyCompanies = Component.lazy('CompaniesScreen', async () => {
  const mod = await import('@features/studio/web/companies');
  return mod.CompaniesScreen;
});
const LazyCompany = Component.lazy('CompanyScreen', async () => {
  const mod = await import('@features/studio/web/company');
  return mod.CompanyScreen;
});
const LazyBank = Component.lazy('BankScreen', async () => {
  const mod = await import('@features/studio/web/bank');
  return mod.BankScreen;
});
const LazyProject = Component.lazy('ProjectScreen', async () => {
  const mod = await import('@features/studio/web/project');
  return mod.ProjectScreen;
});
const LazyRole = Component.lazy('RoleScreen', async () => {
  const mod = await import('@features/studio/web/role');
  return mod.RoleScreen;
});
const LazyCredentials = Component.lazy('CredentialsScreen', async () => {
  const mod = await import('@features/studio/web/credentials');
  return mod.CredentialsScreen;
});
const LazyBankImport = Component.lazy('BankImportScreen', async () => {
  const mod = await import('@features/studio/web/bank-import');
  return mod.BankImportScreen;
});
const LazyProfile = Component.lazy('ProfileScreen', async () => {
  const mod = await import('@features/studio/web/profile');
  return mod.ProfileScreen;
});
const LazyGeneralResume = Component.lazy('GeneralResumeScreen', async () => {
  const mod = await import('@features/studio/web/general-resume');
  return mod.GeneralResumeScreen;
});
const LazyLinkedIn = Component.lazy('LinkedInScreen', async () => {
  const mod = await import('@features/studio/web/linkedin');
  return mod.LinkedInScreen;
});

const LazyWriting = Component.lazy('WritingScreen', async () => {
  const module = await import('@features/studio/web/writing');
  return module.WritingScreen;
});
const LazyWritingEditor = Component.lazy('WritingEditor', async () => {
  const module = await import('@features/studio/web/writing-editor');
  return module.WritingEditor;
});

function screenSkeleton<M>(h: Html.H<M>, title: string) {
  return h.main
    .key(`loading-${title}`)
    .class('workspace-collection')
    .children(
      h.header.class('workspace-header').children(Typography.h1(h).children(title)),
      h.div
        .attrs({ role: 'status', 'aria-label': `Loading ${title.toLowerCase()}` })
        .class('flex flex-col gap-3')
        .children(
          skeleton(h, { height: 11 }),
          skeleton(h, { height: 11 }),
          skeleton(h, { height: 11 }),
        ),
    );
}

function notFoundScreen<M>(h: Html.H<M>) {
  return h.main
    .key('not-found')
    .class('workspace-collection')
    .children(
      h.header.class('workspace-header').children(Typography.h1(h).children('Page not found')),
      h.a
        .attr('href', StudioGate.studioPaths.home)
        .class('font-sans text-label text-accent-text underline underline-offset-4')
        .children('Back to Home'),
    );
}

export type StudioPulseVersions = {
  readonly jobsRev: number;
  readonly companiesRev: number;
  readonly resumesRev: number;
  readonly boardsRev: number;
};

/** Computes the pulse revision dependency for a route so unrelated refreshes do not reload screens. */
export function pulseForRoute(route: Routes.WebRoute, pulse: StudioPulseVersions): number {
  const jobsAndResumes = pulse.jobsRev + pulse.resumesRev;
  const companiesPulse = pulse.companiesRev + pulse.boardsRev + pulse.jobsRev;
  return Match.value(route).pipe(
    Match.tagsExhaustive({
      PublicPage: () => jobsAndResumes,
      Home: () => jobsAndResumes,
      Visitors: () => 0,
      Jobs: () => pulse.jobsRev,
      Job: () => pulse.jobsRev + pulse.resumesRev + pulse.companiesRev,
      JobAdd: () => pulse.jobsRev,
      JobApplications: () => pulse.jobsRev,
      JobWatching: () => pulse.companiesRev + pulse.boardsRev,
      Companies: () => companiesPulse,
      Company: () => companiesPulse,
      Bank: () => 0,
      BankProject: () => 0,
      BankRole: () => 0,
      BankCredentials: () => 0,
      BankImport: () => 0,
      Profile: () => pulse.resumesRev,
      GeneralResume: () => pulse.resumesRev,
      LinkedIn: () => 0,
      Writing: () => 0,
      WritingNew: () => 0,
      WritingPost: () => 0,
      NotFound: () => 0,
    }),
  );
}

/**
 * Mounts only the active Studio route via `Component.lazy` — zero hidden
 * mounted tabs, and each screen splits into its own client chunk. Each screen
 * receives only the pulse revisions it actually depends on.
 */
export function renderStudioScreen<M>(
  h: Html.H<M>,
  route: Routes.WebRoute,
  pulse: StudioPulseVersions,
): View.Content<M, StudioRequirements> {
  const pulseVersion = pulseForRoute(route, pulse);
  return Match.value(route).pipe(
    Match.tagsExhaustive({
      PublicPage: () =>
        LazyHome(h, {
          fallback: () => screenSkeleton(h, 'Home'),
          props: { pulseVersion },
        }),
      Home: () =>
        LazyHome(h, {
          fallback: () => screenSkeleton(h, 'Home'),
          props: { pulseVersion },
        }),
      Visitors: (current) =>
        LazyVisitors(h, {
          fallback: () => screenSkeleton(h, 'Visitor chats'),
          props: {
            ...(current.search.filter === undefined ? {} : { filter: current.search.filter }),
            pulseVersion,
          },
        }),
      Jobs: (current) =>
        LazyJobs(h, {
          fallback: () => screenSkeleton(h, 'Jobs'),
          props: {
            ...(current.search.stage === undefined ? {} : { stage: current.search.stage }),
            ...(current.search.order === undefined ? {} : { order: current.search.order }),
            ...(current.search.q === undefined ? {} : { q: current.search.q }),
            ...(current.search.pick === undefined ? {} : { pick: current.search.pick }),
            ...(current.search.place === undefined ? {} : { place: current.search.place }),
            ...(current.search.workplace === undefined
              ? {}
              : { workplace: current.search.workplace }),
            ...(current.search.posted === undefined ? {} : { posted: current.search.posted }),
            ...(current.search.role === undefined ? {} : { role: current.search.role }),
            ...(current.search.skill === undefined ? {} : { skill: current.search.skill }),
            ...(current.search.payMin === undefined ? {} : { payMin: current.search.payMin }),
            ...(current.search.payMax === undefined ? {} : { payMax: current.search.payMax }),
            ...(current.search.scoreMin === undefined ? {} : { scoreMin: current.search.scoreMin }),
            ...(current.search.scoreMax === undefined ? {} : { scoreMax: current.search.scoreMax }),
            pulseVersion,
          },
        }),
      Job: (current) =>
        LazyJob(h, {
          fallback: () => screenSkeleton(h, 'Job'),
          props: { jobId: current.params.id, pulseVersion },
        }),
      JobAdd: () =>
        LazyJobAdd(h, {
          fallback: () => screenSkeleton(h, 'Add job'),
          props: { pulseVersion },
        }),
      JobApplications: (current) =>
        LazyApplications(h, {
          fallback: () => screenSkeleton(h, 'Applications'),
          props: {
            ...(current.search.status === undefined ? {} : { status: current.search.status }),
            pulseVersion,
          },
        }),
      JobWatching: () =>
        LazyWatching(h, {
          fallback: () => screenSkeleton(h, 'Watching'),
          props: { pulseVersion },
        }),
      Companies: (current) =>
        LazyCompanies(h, {
          fallback: () => screenSkeleton(h, 'Companies'),
          props: {
            ...(current.search.view === undefined ? {} : { view: current.search.view }),
            ...(current.search.watched === undefined ? {} : { watched: current.search.watched }),
            ...(current.search.q === undefined ? {} : { q: current.search.q }),
            ...(current.search.sector === undefined ? {} : { sector: current.search.sector }),
            ...(current.search.size === undefined ? {} : { size: current.search.size }),
            ...(current.search.sort === undefined ? {} : { sort: current.search.sort }),
            ...(current.search.dir === undefined ? {} : { dir: current.search.dir }),
            ...(current.search.hasOpenings === undefined
              ? {}
              : { hasOpenings: current.search.hasOpenings }),
            ...(current.search.keywords === undefined ? {} : { keywords: current.search.keywords }),
            ...(current.search.place === undefined ? {} : { place: current.search.place }),
            ...(current.search.workplace === undefined
              ? {}
              : { workplace: current.search.workplace }),
            ...(current.search.posted === undefined ? {} : { posted: current.search.posted }),
            ...(current.search.openingSort === undefined
              ? {}
              : { openingSort: current.search.openingSort }),
            ...(current.search.hasPay === undefined ? {} : { hasPay: current.search.hasPay }),
            ...(current.search.softwareOnly === undefined
              ? {}
              : { softwareOnly: current.search.softwareOnly }),
            pulseVersion,
          },
        }),
      Company: (current) =>
        LazyCompany(h, {
          fallback: () => screenSkeleton(h, 'Company'),
          props: {
            companyId: current.params.id,
            ...(current.search.keyword === undefined ? {} : { keyword: current.search.keyword }),
            ...(current.search.department === undefined
              ? {}
              : { department: current.search.department }),
            ...(current.search.workplace === undefined
              ? {}
              : { workplace: current.search.workplace }),
            ...(current.search.order === undefined ? {} : { order: current.search.order }),
            ...(current.search.listed === undefined ? {} : { listed: current.search.listed }),
            pulseVersion,
          },
        }),
      Bank: (current) =>
        LazyBank(h, {
          fallback: () => screenSkeleton(h, 'Bank'),
          props: {
            ...(current.search.q === undefined ? {} : { q: current.search.q }),
            pulseVersion,
          },
        }),
      BankProject: (current) =>
        LazyProject(h, {
          fallback: () => screenSkeleton(h, 'Project'),
          props: {
            projectId: current.params.id,
            ...(current.search.tab === undefined ? {} : { tab: current.search.tab }),
            pulseVersion,
          },
        }),
      BankRole: (current) =>
        LazyRole(h, {
          fallback: () => screenSkeleton(h, 'Role'),
          props: { roleId: current.params.id, pulseVersion },
        }),
      BankCredentials: () =>
        LazyCredentials(h, {
          fallback: () => screenSkeleton(h, 'Credentials'),
          props: { pulseVersion },
        }),
      BankImport: (current) =>
        LazyBankImport(h, {
          fallback: () => screenSkeleton(h, 'Import work'),
          props: {
            ...(current.search.role === undefined ? {} : { roleId: current.search.role }),
            pulseVersion,
          },
        }),
      Writing: () => LazyWriting(h, { fallback: () => screenSkeleton(h, 'Writing'), props: {} }),
      WritingNew: () =>
        LazyWritingEditor(h, {
          fallback: () => screenSkeleton(h, 'New post'),
          props: { postId: '' },
        }),
      WritingPost: ({ params }) =>
        LazyWritingEditor(h, {
          key: params.id,
          fallback: () => screenSkeleton(h, 'Edit post'),
          props: { postId: params.id },
        }),
      Profile: () =>
        LazyProfile(h, {
          fallback: () => screenSkeleton(h, 'Profile'),
          props: { pulseVersion },
        }),
      GeneralResume: () =>
        LazyGeneralResume(h, {
          fallback: () => screenSkeleton(h, 'General resume'),
          props: { pulseVersion },
        }),
      LinkedIn: () =>
        LazyLinkedIn(h, {
          fallback: () => screenSkeleton(h, 'LinkedIn'),
          props: { pulseVersion },
        }),
      NotFound: () => notFoundScreen(h),
    }),
  );
}
