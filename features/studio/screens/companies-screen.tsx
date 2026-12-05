import { AgentFooter } from '@features/studio/components/agent-footer';
import { searchWords } from '@features/studio/components/jobs-list';
import { detailColumn } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { List, ListLink } from '@repo/design-system/ui/list';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import { useStudioCompanies } from '@repo/jobs/ui/studio-companies';
import type { StudioCompany } from '@repo/jobs/ui/studio-companies';
import { useState } from 'react';
import { View } from 'react-native';

const pageSize = 25;
function CompanyRow({ company }: { readonly company: StudioCompany }) {
  const { Link } = useStudioRouter();
  return (
    <Link href={studioPaths.company(company.id)}>
      <ListLink>
        <View className="min-w-0 flex-1 gap-1">
          <Text variant="label">{company.name}</Text>
          {company.domain || company.board ? (
            <Text variant="caption" tone="muted">
              {company.domain || company.board?.provider}
            </Text>
          ) : null}
        </View>
        {company.watched ? (
          <Text variant="caption" tone="muted">
            Watching
          </Text>
        ) : null}
        <Icon name="chevron-right" className="text-fg-muted" />
      </ListLink>
    </Link>
  );
}

export function CompaniesScreen() {
  const { PlaceScreen } = useStudioRouter();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const companyDirectory = useStudioCompanies();
  const words = searchWords(query);
  const matches =
    words.length === 0
      ? companyDirectory
      : companyDirectory.filter((company) => {
          const text = `${company.name} ${company.domain}`.toLowerCase();
          return words.every((word) => text.includes(word));
        });
  const start = page * pageSize;
  const rows = matches.slice(start, start + pageSize);
  const total = matches.length;
  const count = total === 1 ? '1 company' : `${total.toLocaleString('en-US')} companies`;
  return (
    <PlaceScreen
      title="Companies"
      scrollKey="companies"
      contentClassName={detailColumn}
      footer={<AgentFooter placeholder="Ask about your jobs…" />}
    >
      <View className="gap-3">
        <TextField
          label="Search companies"
          placeholder="Name or website"
          value={query}
          onChangeText={(text) => {
            setPage(0);
            setQuery(text);
          }}
          inputMode="search"
          enterKeyHint="search"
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
              <CompanyRow key={company.id} company={company} />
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
    </PlaceScreen>
  );
}
