import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { List, ListLink } from '@repo/design-system/ui/list';
import { Nav, NavItem } from '@repo/design-system/ui/nav';
import {
  BackLink,
  Panel,
  PanelBody,
  PanelHeader,
  Shell,
  Sidebar,
  SidebarLink,
  SidebarOwner,
} from '@repo/design-system/ui/shell';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { View } from 'react-native';

import { sampleCompanies } from '@/lib/proposals/companies-portal-data';
import type { SampleCompany } from '@/lib/proposals/companies-portal-types';

type TagTone = 'neutral' | 'accent' | 'solid' | 'danger';

const frameTones: Record<TagTone, string> = {
  neutral: 'border-line bg-surface-raised',
  accent: 'border-accent bg-selected',
  solid: 'border-accent bg-accent',
  danger: 'border-danger bg-surface-raised',
};

const labelTones: Record<TagTone, string> = {
  neutral: 'text-fg-muted',
  accent: 'text-fg',
  solid: 'text-on-accent',
  danger: 'text-danger',
};

export function MetaTag({
  label,
  tone = 'neutral',
}: {
  readonly label: string;
  readonly tone?: TagTone;
}) {
  return (
    <View className={`rounded-control border px-2 py-0.5 ${frameTones[tone]}`}>
      <Text variant="micro" className={labelTones[tone]}>
        {label}
      </Text>
    </View>
  );
}

export function EmptyFilterNotice({
  title,
  body,
  actionLabel,
  onAction,
}: {
  readonly title: string;
  readonly body: string;
  readonly actionLabel?: string;
  readonly onAction?: () => void;
}) {
  return (
    <View className="items-start gap-2 rounded-surface border border-line bg-surface-raised p-4">
      <Text variant="label">{title}</Text>
      <Text variant="caption" tone="muted" className="text-pretty">
        {body}
      </Text>
      {actionLabel && onAction ? (
        <Button size="small" onPress={onAction} className="mt-1">
          {actionLabel}
        </Button>
      ) : null}
    </View>
  );
}

const navPlaces = [
  { id: 'home', label: 'Home', short: 'Home', icon: 'home', selected: false },
  { id: 'jobs', label: 'Jobs', short: 'Jobs', icon: 'jobs', selected: false },
  { id: 'companies', label: 'Companies', short: 'Companies', icon: 'companies', selected: true },
  { id: 'bank', label: 'Knowledge bank', short: 'Bank', icon: 'bank', selected: false },
  { id: 'profile', label: 'Profile', short: 'Profile', icon: 'profile', selected: false },
] as const;

export function ProposalStudioFrame({
  title,
  backLabel,
  onBack,
  action,
  bar,
  jobsCount,
  children,
}: {
  readonly title: string;
  readonly backLabel?: string;
  readonly onBack?: () => void;
  readonly action?: ReactNode;
  readonly bar?: ReactNode;
  readonly jobsCount: number;
  readonly children: ReactNode;
}) {
  const placeCounts: Partial<Record<string, string>> = {
    jobs: String(jobsCount),
    bank: '172',
  };
  return (
    <Shell className="h-auto min-h-0 flex-1">
      <Sidebar>
        <SidebarOwner name="Brendan Eggers" />
        <Nav variant="side" aria-label="Places">
          {navPlaces.map((place) => (
            <NavItem
              key={place.id}
              label={place.label}
              icon={place.icon}
              count={placeCounts[place.id]}
              selected={place.selected}
            />
          ))}
        </Nav>
        <View className="mt-auto">
          <SidebarLink label="View public page" icon="arrow-up-right" />
        </View>
      </Sidebar>
      <Panel>
        <PanelHeader
          title={title}
          back={backLabel && onBack ? <BackLink label={backLabel} onPress={onBack} /> : undefined}
          action={action}
        />
        {bar}
        <View className="min-h-0 flex-1">{children}</View>
      </Panel>
      <Nav variant="tab" aria-label="Places" className="desktop:hidden">
        {navPlaces.map((place) => (
          <NavItem key={place.id} label={place.short} icon={place.icon} selected={place.selected} />
        ))}
      </Nav>
    </Shell>
  );
}

const pageSize = 8;

export function TodayCompanies({
  companies = sampleCompanies,
  watchedIds,
  jobsCount,
}: {
  readonly companies?: ReadonlyArray<SampleCompany>;
  readonly watchedIds: ReadonlySet<string>;
  readonly jobsCount: number;
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const words = query.trim().toLowerCase().split(/\s+/u).filter(Boolean);
  const sorted = companies.toSorted((a, b) => a.name.localeCompare(b.name, 'en'));
  const matches =
    words.length === 0
      ? sorted
      : sorted.filter((company) => {
          const text = `${company.name} ${company.domain}`.toLowerCase();
          return words.every((word) => text.includes(word));
        });
  const start = page * pageSize;
  const rows = matches.slice(start, start + pageSize);
  const total = matches.length;
  const count = total === 1 ? '1 company' : `${total.toLocaleString('en-US')} companies`;

  return (
    <ProposalStudioFrame title="Companies" jobsCount={jobsCount}>
      <PanelBody>
        <View className="mx-auto w-full max-w-2xl gap-3 px-4 py-6 desktop:px-8 desktop:py-8">
          <TextField
            label="Search companies"
            placeholder="Name or website"
            value={query}
            onChangeText={(text) => {
              setPage(0);
              setQuery(text);
            }}
            inputMode="search"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect={false}
          />
          <View className="min-h-11 flex-row flex-wrap items-center justify-between gap-2">
            <Text variant="caption" tone="muted" role="status" className="tabular-nums">
              {total > pageSize ? `${start + 1}–${start + rows.length} of ${count}` : count}
            </Text>
            {total > pageSize ? (
              <View className="flex-row gap-2">
                <Button size="small" disabled={page === 0} onPress={() => setPage(page - 1)}>
                  Previous
                </Button>
                <Button
                  size="small"
                  disabled={start + rows.length === total}
                  onPress={() => setPage(page + 1)}
                >
                  Next
                </Button>
              </View>
            ) : null}
          </View>
          {rows.length > 0 ? (
            <List variant="flush" aria-label="Company directory">
              {rows.map((company) => (
                <ListLink key={company.id}>
                  <View className="min-w-0 flex-1 gap-1">
                    <Text variant="label">{company.name}</Text>
                    {company.domain || company.provider ? (
                      <Text variant="caption" tone="muted">
                        {company.domain || company.provider.toLowerCase()}
                      </Text>
                    ) : null}
                  </View>
                  {watchedIds.has(company.id) ? (
                    <Text variant="caption" tone="muted">
                      Watching
                    </Text>
                  ) : null}
                  <Icon name="chevron-right" className="text-fg-muted" />
                </ListLink>
              ))}
            </List>
          ) : (
            <Text tone="muted">
              {words.length
                ? 'No matching companies. Try another name or website.'
                : 'The company directory is empty.'}
            </Text>
          )}
        </View>
      </PanelBody>
    </ProposalStudioFrame>
  );
}
