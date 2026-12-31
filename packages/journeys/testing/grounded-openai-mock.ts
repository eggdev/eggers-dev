import { createServer } from 'node:http';

type GroundedMockCounts = {
  fitCalls: number;
  slotCalls: number;
  checkCalls: number;
  summaryCalls: number;
};

type PromptEntry = {
  readonly id: string;
  readonly text: string;
};

function toRecord(value: unknown): globalThis.Record<string, unknown> {
  return typeof value === 'object' && value !== null && !globalThis.Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}

function promptTextOf(body: globalThis.Record<string, unknown>): string {
  const { messages } = body;
  if (!globalThis.Array.isArray(messages)) {
    return '';
  }
  return messages
    .map((msg) => {
      const { content } = toRecord(msg);
      return typeof content === 'string' ? content : '';
    })
    .join('\n');
}

function parsePromptFacts(prompt: string): PromptEntry[] {
  const entries: PromptEntry[] = [];
  const seen = new Set<string>();
  for (const match of prompt.matchAll(/^\s*\[(F\d+)\]\s+(.+)$/gmu)) {
    const id = match[1]?.trim() ?? '';
    const text = match[2]?.trim() ?? '';
    if (id && text && !seen.has(id)) {
      seen.add(id);
      entries.push({ id, text });
    }
  }
  return entries;
}

function buildFitAnswer(prompt: string) {
  const facts = parsePromptFacts(prompt);
  const fallback: PromptEntry = {
    id: 'F1',
    text: 'Cut the queue backlog by 40 percent in one quarter.',
  };
  const queueFact = facts.find((entry) => /queue|\d/iu.test(entry.text)) ?? facts[0] ?? fallback;
  const guideFact =
    facts.find((entry) => entry.id !== queueFact.id && /guide|on-call/iu.test(entry.text)) ??
    facts.find((entry) => entry.id !== queueFact.id) ??
    queueFact;

  return {
    score: 8,
    recommendation: 'Apply',
    summary:
      'Your queue reliability and on-call documentation match the core engineering work, while Go remains a gap.',
    roleProblem: 'Keep the delivery queues fast and write guides for on-call engineers.',
    strengths: [
      {
        text: queueFact.text,
        facts: [queueFact.id],
      },
      ...(guideFact.id === queueFact.id
        ? []
        : [
            {
              text: guideFact.text,
              facts: [guideFact.id],
            },
          ]),
      // Adversarial ungrounded claim with numbers 99 and 50 absent from the bank:
      // checkedFit must strip this strength before persisting or rendering.
      {
        text: 'Cut tail latency by 99 percent across 50 microservices.',
        facts: [queueFact.id],
      },
    ],
    gaps: [{ text: 'No production Go experience in the bank.', kind: 'skill' }],
    qualifications: [
      {
        text: 'Experience running queues in production',
        kind: 'required',
        status: 'found',
        facts: [queueFact.id],
      },
    ],
    duties: [
      {
        text: 'Keep the delivery queues fast',
        status: 'found',
        facts: [queueFact.id],
      },
      {
        text: 'Write guides for on-call engineers',
        status: 'found',
        facts: [guideFact.id],
      },
    ],
    skills: [
      {
        name: 'On-call documentation',
        status: 'found',
        facts: [guideFact.id],
      },
      {
        name: 'Go',
        status: 'missing',
        facts: [],
      },
    ],
    technologies: ['Go'],
    promptAlerts: [],
  };
}

function extractSlotIds(schemaProps: globalThis.Record<string, unknown>, prompt: string): string[] {
  const slotsObj = toRecord(schemaProps['slots']);
  const itemsObj = toRecord(slotsObj['items']);
  const itemProps = toRecord(itemsObj['properties']);
  const slotIdSchema = toRecord(itemProps['slotId']);
  const rawEnum = slotIdSchema['enum'];
  if (globalThis.Array.isArray(rawEnum)) {
    const fromSchema = rawEnum.filter((entry): entry is string => typeof entry === 'string');
    if (fromSchema.length > 0) {
      return fromSchema;
    }
  }
  return [
    ...new Set([...prompt.matchAll(/^Slot (S\d+)$/gmu)].map((m) => m[1] ?? '').filter(Boolean)),
  ];
}

function firstFactOfSlot(prompt: string, slotId: string): string {
  const marker = `Slot ${slotId}\n`;
  const start = prompt.indexOf(marker);
  if (start === -1) {
    return 'Cut the queue backlog by 40 percent in one quarter.';
  }
  const nextSlot = prompt.indexOf('\nSlot S', start + marker.length);
  const block = prompt.slice(start, nextSlot === -1 ? prompt.length : nextSlot);
  const factMatch = /^- \[1\] (.+)$/mu.exec(block);
  return factMatch?.[1]?.trim() || 'Cut the queue backlog by 40 percent in one quarter.';
}

function buildSlotAnswer(schemaProps: globalThis.Record<string, unknown>, prompt: string) {
  const slotIds = extractSlotIds(schemaProps, prompt);
  return {
    slots: slotIds.map((slotId) => {
      const quote = firstFactOfSlot(prompt, slotId);
      return {
        slotId,
        part: /\d/u.test(quote) ? 'Result' : 'Action',
        text: quote,
      };
    }),
  };
}

function buildCheckAnswer(prompt: string) {
  const lineNumbers = [...prompt.matchAll(/^Line (\d+):/gmu)].map((m) => Number(m[1]));
  const count = lineNumbers.length > 0 ? Math.max(...lineNumbers) : 1;
  return {
    checks: globalThis.Array.from({ length: count }, (_, idx) => ({
      line: idx + 1,
      verdict: 'supported',
      phrase: '',
    })),
  };
}

function buildSummaryAnswer(prompt: string) {
  const bullets: PromptEntry[] = [];
  for (const match of prompt.matchAll(/^(B\d+)(?: \[side project\])?: (.+)$/gmu)) {
    const id = match[1]?.trim() ?? '';
    const text = match[2]?.trim() ?? '';
    if (id && text) {
      bullets.push({ id, text });
    }
  }
  const chosen = bullets.find((entry) => /\d/u.test(entry.text)) ?? bullets[0];
  if (!chosen) {
    return { summary: [] };
  }
  return {
    summary: [
      {
        text: 'Senior Software Engineer at Quillfeather Systems building reliable production queues and on-call engineering guides.',
        bullets: [chosen.id],
      },
    ],
  };
}

function schemaPropertiesOf(parsed: globalThis.Record<string, unknown>) {
  const format = toRecord(parsed['response_format']);
  const jsonSchema = toRecord(format['json_schema']);
  const schema = toRecord(jsonSchema['schema']);
  return toRecord(schema['properties']);
}

/**
 * Starts a deterministic local OpenAI-compatible HTTP server on `127.0.0.1:0`
 * answering `POST /v1/chat/completions` for fit rating and resume generation.
 */
export async function startGroundedOpenAiMock() {
  const counts: GroundedMockCounts = {
    fitCalls: 0,
    slotCalls: 0,
    checkCalls: 0,
    summaryCalls: 0,
  };

  const server = createServer((req, res) => {
    if (req.method !== 'POST' || !req.url?.endsWith('/chat/completions')) {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'not found' }));
      return;
    }
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf-8');
      const parsed = toRecord(JSON.parse(raw));
      const props = schemaPropertiesOf(parsed);
      const prompt = promptTextOf(parsed);

      let contentObj: unknown;
      if ('recommendation' in props) {
        counts.fitCalls += 1;
        contentObj = buildFitAnswer(prompt);
      } else if ('slots' in props) {
        counts.slotCalls += 1;
        contentObj = buildSlotAnswer(props, prompt);
      } else if ('checks' in props) {
        counts.checkCalls += 1;
        contentObj = buildCheckAnswer(prompt);
      } else if ('summary' in props) {
        counts.summaryCalls += 1;
        contentObj = buildSummaryAnswer(prompt);
      } else if ('technologies' in props) {
        contentObj = { technologies: [] };
      } else {
        res.writeHead(400, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'unrecognized schema' }));
        return;
      }

      const completion = {
        id: 'chatcmpl-grounded-mock',
        object: 'chat.completion',
        model: 'muse-glimmer-1.5-30b',
        choices: [
          {
            index: 0,
            finish_reason: 'stop',
            message: {
              role: 'assistant',
              content: JSON.stringify(contentObj),
            },
          },
        ],
        usage: {
          prompt_tokens: 120,
          completion_tokens: 64,
          total_tokens: 184,
        },
      };
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(completion));
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Expected TCP address from local OpenAI mock server.');
  }
  const baseUrl = `http://127.0.0.1:${address.port}/v1`;

  return {
    baseUrl,
    counts,
    stop: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}
