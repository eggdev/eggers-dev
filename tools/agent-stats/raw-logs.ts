import { existsSync } from 'node:fs';

import type { AgentKey, Tokens } from '@repo/bank/contract/agent-stats';
import * as T3Runs from '@tools/agent-stats/t3-runs';
import * as Usage from '@tools/agent-stats/usage';
import type { MachineRead } from '@tools/agent-stats/usage';
import { Glob } from 'bun';

/*
 * The tokens of a machine's session logs, for a machine with no T3 Code
 * usage summary. It reads only the usage fields of each line and the time:
 * no message, prompt or path leaves this file. The cost is unknown here, so
 * it is 0.
 *
 * - Claude Code: each assistant line of `~/.claude/projects/**\/*.jsonl` has
 *   `message.usage`. Streaming repeats a response across lines, so a
 *   response counts once by its `message.id` and `requestId`.
 * - Codex: each `token_count` event of `~/.codex/sessions/**\/*.jsonl` has
 *   `info.last_token_usage`, the tokens of one response. A repeat of an event
 *   with the same running total counts once.
 */

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const number = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;

/** One counted response: its agent, its day and its tokens. */
type Counted = { readonly agent: AgentKey; readonly day: string; readonly tokens: Tokens };

/** The responses of one Claude Code log, each once by its message and request. */
export function claudeResponses(lines: string, timeZone: string, seen: Set<string>): Counted[] {
  const counted: Counted[] = [];
  for (const line of lines.split('\n')) {
    if (!line.includes('"usage"')) {
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    if (
      !isRecord(parsed) ||
      !isRecord(parsed['message']) ||
      !isRecord(parsed['message']['usage'])
    ) {
      continue;
    }
    const { usage, id } = parsed['message'];
    const key = `${String(id)}:${String(parsed['requestId'])}`;
    const time = Date.parse(typeof parsed['timestamp'] === 'string' ? parsed['timestamp'] : '');
    if (seen.has(key) || Number.isNaN(time)) {
      continue;
    }
    seen.add(key);
    counted.push({
      agent: 'claude-code',
      day: T3Runs.dayIn(time, timeZone),
      tokens: Usage.tokensFrom({
        uncachedInput: number(usage['input_tokens']),
        cachedInput: number(usage['cache_read_input_tokens']),
        cacheCreation: number(usage['cache_creation_input_tokens']),
        output: number(usage['output_tokens']),
        reasoning: 0,
        costUsd: 0,
      }),
    });
  }
  return counted;
}

/** The responses of one Codex log, from its `token_count` events. */
export function codexResponses(lines: string, timeZone: string): Counted[] {
  const counted: Counted[] = [];
  let lastTotal = -1;
  for (const line of lines.split('\n')) {
    if (!line.includes('"token_count"')) {
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    const payload = isRecord(parsed) ? parsed['payload'] : undefined;
    const info = isRecord(payload) ? payload['info'] : undefined;
    if (!isRecord(parsed) || !isRecord(info) || !isRecord(info['last_token_usage'])) {
      continue;
    }
    const running = isRecord(info['total_token_usage'])
      ? number(info['total_token_usage']['total_tokens'])
      : -2;
    const time = Date.parse(typeof parsed['timestamp'] === 'string' ? parsed['timestamp'] : '');
    if (running === lastTotal || Number.isNaN(time)) {
      continue;
    }
    lastTotal = running;
    const last = info['last_token_usage'];
    const cached = number(last['cached_input_tokens']);
    counted.push({
      agent: 'codex',
      day: T3Runs.dayIn(time, timeZone),
      tokens: Usage.tokensFrom({
        uncachedInput: Math.max(0, number(last['input_tokens']) - cached),
        cachedInput: cached,
        cacheCreation: number(last['cache_write_input_tokens']),
        output: number(last['output_tokens']),
        reasoning: number(last['reasoning_output_tokens']),
        costUsd: 0,
      }),
    });
  }
  return counted;
}

/**
 * The read of this machine's session logs, under `home`, as a machine with
 * the host ID `hostId`. Each log is one session. The read covers the days
 * from its first response to `today`.
 */
export async function readRawLogs(
  home: string,
  hostId: string,
  label: string,
  timeZone: string,
  today: string,
): Promise<MachineRead> {
  const days: Record<string, Partial<Record<AgentKey, Tokens>>> = {};
  const sessions: Partial<Record<AgentKey, number>> = {};
  const seen = new Set<string>();
  const sources = [
    { agent: 'claude-code', root: `${home}/.claude/projects` },
    { agent: 'codex', root: `${home}/.codex/sessions` },
  ] as const;
  for (const { agent, root } of sources.filter((source) => existsSync(source.root))) {
    for await (const path of new Glob('**/*.jsonl').scan({
      cwd: root,
      absolute: true,
      onlyFiles: true,
    })) {
      const lines = await Bun.file(path).text();
      const counted =
        agent === 'claude-code'
          ? claudeResponses(lines, timeZone, seen)
          : codexResponses(lines, timeZone);
      if (counted.length > 0) {
        sessions[agent] = (sessions[agent] ?? 0) + 1;
      }
      for (const item of counted) {
        const ofDay = days[item.day] ?? {};
        ofDay[item.agent] = Usage.added(ofDay[item.agent] ?? Usage.zeroTokens, item.tokens);
        days[item.day] = ofDay;
      }
    }
  }
  const first = Object.keys(days).toSorted()[0] ?? today;
  return {
    hostIds: [hostId],
    label,
    source: 'raw-logs',
    since: first,
    until: today,
    sessions,
    days,
  };
}
