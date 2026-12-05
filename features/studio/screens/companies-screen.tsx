import { AgentFooter } from '@features/studio/components/agent-footer';
import { searchWords } from '@features/studio/components/jobs-list';
import { detailColumn, externalLink } from '@features/studio/components/parts';
import { useStudioRouter, webAddressOf } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { List } from '@repo/design-system/ui/list';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import type { Company } from '@repo/jobs/contract/companies';
import { companyDirectory, directoryBoard } from '@repo/jobs/ui/company-directory';
import { useState } from 'react';
import { View } from 'react-native';

const pageSize = 25;
const back = { label: 'Jobs', href: studioPaths.jobs } as const;

function CompanyRow({ company }: { readonly company: Company }) {
  const { ExternalLink } = useStudioRouter();
  const board = directoryBoard(company);
  const boardUrl = webAddressOf(board?.url ?? '');
  const careers = webAddressOf(company.careers);
  return (
    <View role="listitem" className="border-t border-line py-3">
      <Text role="heading" aria-level={2} variant="label">
        {company.name}
      </Text>
      <View className="flex-row flex-wrap items-center gap-x-3">
        {company.domain ? (
          <ExternalLink href={`https://${company.domain}`} className={externalLink}>
            {company.domain}
          </ExternalLink>
        ) : null}
        {careers && careers !== boardUrl ? (
          <ExternalLink href={careers} className={externalLink}>
            Careers
          </ExternalLink>
        ) : null}
        {board && boardUrl ? (
          <ExternalLink href={boardUrl} className={externalLink}>
            {`${board.provider} jobs`}
          </ExternalLink>
        ) : null}
      </View>
      {company.status === 'not-found' ? (
        <Text variant="caption" tone="muted">
          No careers page or job board on file.
        </Text>
      ) : null}
    </View>
  );
}

export function CompaniesScreen() {
  const { PlaceScreen } = useStudioRouter();
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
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
      back={back}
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
        <View className="flex-row flex-wrap items-center justify-between gap-2">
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
              <CompanyRow key={`${company.name}/${company.domain}`} company={company} />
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
