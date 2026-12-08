import { agentNames, staleStatsDays, statsAgeDays } from '@repo/bank/contract/agent-stats';
import type { AgentStats, AgentStatsDocument, Tokens } from '@repo/bank/contract/agent-stats';
import { readAgentStats } from '@repo/bank/contract/agent-stats-check';
import { countText, dayText, tokenText } from '@repo/bank/contract/agent-stats-facts';
import { Text } from '@repo/design-system/ui/text';
import { View } from 'react-native';

/*
 * The agent stats on their project: when they were measured, a flag when the
 * daily refresh has stopped, and the numbers behind the facts. The cost is
 * T3 Code's estimate at API list prices: the studio shows it, and no fact
 * states it.
 */

/** The document of the record, read with the check of an upload as of its own day. */
function documentOf(stats: AgentStats): AgentStatsDocument | null {
  const read = readAgentStats(stats.document, Date.parse(stats.asOf));
  return 'document' in read ? read.document : null;
}

const usd = (value: number) =>
  value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/** The line of one agent's tokens: the total, then the split of cached context and output. */
const tokensLine = (tokens: Tokens) =>
  `${tokenText(tokens.total)} tokens: ${tokenText(tokens.cachedInput + tokens.cacheCreation)} cached context, ${tokenText(tokens.output)} output, ${tokenText(tokens.uncachedInput)} new input. About ${usd(tokens.costUsd)} at API list prices.`;

/** "Stats as of", and the flag when they are older than `staleStatsDays`. */
function StatsAsOf({ asOf, now }: { readonly asOf: string; readonly now: number }) {
  const age = statsAgeDays(asOf, now);
  return (
    <View className="gap-1">
      <Text variant="caption" tone="muted">{`Stats as of ${dayText(asOf.slice(0, 10))}`}</Text>
      {age > staleStatsDays ? (
        <Text role="alert" variant="caption" tone="danger" className="text-pretty">
          {`These stats are ${String(age)} days old. The daily refresh has stopped: run the agent stats collector, or check its timer.`}
        </Text>
      ) : null}
    </View>
  );
}

function Row({ label, value }: { readonly label: string; readonly value: string }) {
  return (
    <View className="gap-0.5">
      <Text variant="caption" className="font-medium">
        {label}
      </Text>
      <Text variant="caption" tone="muted" className="text-pretty">
        {value}
      </Text>
    </View>
  );
}

/**
 * The numbers behind the stats facts, by source. Each source keeps its own
 * numbers, and the panel adds none across sources.
 */
export function AgentStatsPanel({
  stats,
  now,
}: {
  readonly stats: AgentStats;
  readonly now: number;
}) {
  const document = documentOf(stats);
  return (
    <View
      aria-label="Agent stats"
      className="gap-3 rounded-surface border border-line bg-surface p-3"
    >
      <StatsAsOf asOf={stats.asOf} now={now} />
      <Text variant="caption" tone="muted" className="text-pretty">
        Your agent use keeps these facts up to date each day. You can mark one Private or delete it,
        and the refresh respects that. The numbers are not edited by hand.
      </Text>
      {document?.usage ? (
        <View className="gap-2">
          <Text variant="label">{`Tokens, ${dayText(document.usage.since)} to ${dayText(document.usage.until)}`}</Text>
          {document.usage.agents.map((item) => (
            <Row
              key={item.agent}
              label={agentNames[item.agent]}
              value={tokensLine(item.last90Days)}
            />
          ))}
          {document.usage.machines.map((machine) => (
            <Row
              key={machine.host}
              label={`${machine.label}, from ${dayText(machine.since)}${machine.source === 'raw-logs' ? ', counted from the session logs' : ''}`}
              value={machine.agents
                .map(
                  (item) =>
                    `${agentNames[item.agent]} ${tokenText(item.tokens.total)}, ${countText(item.sessions)} sessions`,
                )
                .join('; ')}
            />
          ))}
        </View>
      ) : null}
      {document?.t3 ? (
        <View className="gap-2">
          <Text variant="label">T3 Code runs</Text>
          {document.t3.agents.map((item) => (
            <Row
              key={item.agent}
              label={agentNames[item.agent]}
              value={`${countText(item.runs)} runs in ${countText(item.threads)} threads, ${countText(item.agentHours)} agent hours, ${countText(item.pullRequests)} linked pull requests (${countText(item.merged)} merged). Models: ${item.models.join(', ')}.`}
            />
          ))}
        </View>
      ) : null}
      {document?.github ? (
        <View className="gap-2">
          <Text variant="label">GitHub attribution</Text>
          {document.github.agents.map((item) => (
            <Row
              key={item.agent}
              label={agentNames[item.agent]}
              value={`${countText(item.commits)} commits${item.firstCommit ? ` since ${dayText(item.firstCommit)}` : ''}, ${countText(item.pullRequests)} pull requests.`}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
