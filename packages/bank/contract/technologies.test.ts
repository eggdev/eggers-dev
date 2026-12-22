import { describe, expect, test } from 'bun:test';

import * as Catalog from '@repo/bank/contract/catalog';
import * as Limits from '@repo/bank/contract/limits';
import * as Technologies from '@repo/bank/contract/technologies';

const keysIn = (...texts: ReadonlyArray<string>) =>
  Technologies.findTechnologies(texts).map((match) => match.key);

describe('the catalog', () => {
  test('holds about 150 technologies or more, each key once, each with a kind', () => {
    expect(Catalog.catalog.length).toBeGreaterThanOrEqual(150);
    expect(new Set(Catalog.catalog.map((entry) => entry.key)).size).toBe(Catalog.catalog.length);
    for (const entry of Catalog.catalog) {
      expect(Technologies.technologyKeyOf(entry.name)).not.toBe('');
      expect(entry.name.length).toBeLessThanOrEqual(Limits.bankLimits.technology);
    }
  });

  test('no name or alias of one entry names another entry', () => {
    for (const entry of Catalog.catalog) {
      const names = [
        ...(entry.nameMatch === 'none' ? [] : [entry.name]),
        ...entry.aliases,
        ...entry.related,
      ];
      for (const name of names) {
        expect({ name, key: Technologies.catalogEntryOf(name.replace(/^=/u, ''))?.key }).toEqual({
          name,
          key: entry.key,
        });
      }
    }
  });
});

describe('the key of a name', () => {
  test('joins the ways to write one name', () => {
    expect(Technologies.technologyKeyOf('Next.js')).toBe('nextjs');
    expect(Technologies.technologyKeyOf(' next JS ')).toBe('nextjs');
    expect(Technologies.technologyKeyOf('C++')).toBe('cpp');
    expect(Technologies.technologyKeyOf('C#')).toBe('csharp');
    expect(Technologies.technologyKeyOf('.NET')).toBe('dotnet');
    expect(Technologies.technologyKeyOf('—')).toBe('');
  });

  test('a typed name takes its catalog entry, by name or alias, in any case', () => {
    expect(Technologies.technologyOf('postgres')).toEqual({
      key: 'postgresql',
      name: 'PostgreSQL',
      kind: 'database',
    });
    expect(Technologies.technologyOf('NEXTJS')).toEqual({
      key: 'nextjs',
      name: 'Next.js',
      kind: 'framework',
    });
    expect(Technologies.technologyOf('ts')?.name).toBe('TypeScript');
    expect(Technologies.technologyOf('go')?.name).toBe('Go');
  });

  test('a name the catalog lacks keeps its spelling, with its own key', () => {
    expect(Technologies.technologyOf('  Temporal   Cloud ')).toEqual({
      key: 'temporalcloud',
      name: 'Temporal Cloud',
      kind: null,
    });
    expect(Technologies.technologyOf('!!')).toBeUndefined();
  });

  test('the catalog offers names that start with what the owner types, without those taken', () => {
    expect(Technologies.catalogMatches('nex').map((entry) => entry.name)).toEqual(['Next.js']);
    expect(Technologies.catalogMatches('postg')[0]?.name).toBe('PostgreSQL');
    expect(
      Technologies.catalogMatches('react')
        .map((entry) => entry.name)
        .slice(0, 2),
    ).toEqual(['React', 'React Native']);
    expect(
      Technologies.catalogMatches('react', new Set(['react'])).map((entry) => entry.key),
    ).not.toContain('react');
    expect(Technologies.catalogMatches('   ')).toEqual([]);
  });
});

describe('the matcher', () => {
  test('finds Next.js written any way, on word boundaries', () => {
    for (const text of ['Built on Next.js.', 'a NextJS app', 'with next.js 15', 'next js routes']) {
      expect(keysIn(text)).toEqual(['nextjs']);
    }
    expect(keysIn('The next job starts.')).toEqual([]);
  });

  test('leaves "go" the word alone, and finds Go the language in its context', () => {
    expect(keysIn('We had to go fast, and go live by May.')).toEqual([]);
    expect(keysIn('Go to market took a quarter. Go-live was in May.')).toEqual([]);
    expect(keysIn('Wrote the ingest service in Go.')).toEqual(['go']);
    expect(keysIn('Moved two Go services onto Kubernetes.')).toEqual(['go', 'kubernetes']);
    expect(keysIn('Stack: TypeScript, Go and Rust.')).toEqual(['typescript', 'go', 'rust']);
    expect(keysIn('Rewrote it in golang.')).toEqual(['go']);
  });

  test('a name inside a longer name counts only at its start', () => {
    expect(keysIn('A Next JS app.')).toEqual(['nextjs']);
    expect(keysIn('Built on Effect TS.')).toEqual(['effect']);
    expect(keysIn('Jobs on AWS Lambda.')).toEqual(['aws', 'aws-lambda']);
    expect(keysIn('A React Native app.')).toEqual(['react', 'react-native']);
  });

  test('a short alias that is a common word needs its case', () => {
    expect(keysIn('The TS types caught it.')).toEqual(['typescript']);
    expect(keysIn('Saved ts and ms in the log.')).toEqual([]);
    expect(keysIn('We let the pipes rust.')).toEqual([]);
    expect(keysIn('A Spring Boot API.')).toEqual(['spring']);
    expect(keysIn('In the spring we shipped.')).toEqual([]);
    expect(keysIn('Took the express train.')).toEqual([]);
  });

  test('a name inside a longer word or a dotted name does not count', () => {
    expect(keysIn('A JavaScript app.')).toEqual(['javascript']);
    expect(keysIn('A Node.js worker.')).toEqual(['nodejs']);
    expect(keysIn('An ASP.NET site.')).toEqual(['aspnet']);
    expect(keysIn('A .NET service and a C# client, with C++ bindings.')).toEqual([
      'dotnet',
      'csharp',
      'cpp',
    ]);
    expect(keysIn('MySQL and PostgreSQL.')).toEqual(['mysql', 'postgresql']);
  });

  test('an alias counts for its technology, once, in the order of first mention', () => {
    const found = Technologies.findTechnologies([
      'Payments queue',
      'Moved the ledger from Postgres to DynamoDB.',
      'The PostgreSQL replica stayed for reports.',
    ]);
    expect(found.map((match) => [match.key, match.name, match.kind])).toEqual([
      ['postgresql', 'PostgreSQL', 'database'],
      ['dynamodb', 'DynamoDB', 'database'],
    ]);
    expect(found[0]?.evidence).toBe('Moved the ledger from Postgres to DynamoDB.');
  });

  test('finds MCP in its case or by its full name, so a posting and the bank share one key', () => {
    expect(keysIn('You will build MCP servers for our agents.')).toEqual(['mcp']);
    expect(keysIn('Experience with the Model Context Protocol.')).toEqual(['mcp']);
    expect(keysIn('Paid 3 mcp a week.')).toEqual([]);
    expect(Technologies.technologyOf('mcp')).toEqual({ key: 'mcp', name: 'MCP', kind: 'tool' });
    expect(Technologies.technologyOf('Model Context Protocol')?.key).toBe('mcp');
  });

  test('finds the AI, agent and retrieval technologies that postings name', () => {
    expect(
      keysIn(
        'Agents on LangGraph and LlamaIndex, with CrewAI and the Vercel AI SDK.',
        'Models from OpenAI, Anthropic and Google Gemini, on AWS Bedrock and Hugging Face.',
        'Serve them with Ollama or vLLM.',
        'Retrieval in pgvector, Pinecone, Weaviate, Qdrant, ChromaDB or Milvus.',
      ),
    ).toEqual([
      'langgraph',
      'llamaindex',
      'crewai',
      'vercel-ai-sdk',
      'vercel',
      'openai-api',
      'claude-api',
      'gemini-api',
      'amazon-bedrock',
      'aws',
      'hugging-face',
      'ollama',
      'vllm',
      'pgvector',
      'pinecone',
      'weaviate',
      'qdrant',
      'chromadb',
      'milvus',
    ]);
    // A common word in lower case stays a word.
    expect(keysIn('A pinecone fell on the bedrock.')).toEqual([]);
  });

  test('the evidence is the sentence of the match, from one text only', () => {
    const [match] = Technologies.findTechnologies([
      'We shipped weekly. The admin moved to React in a month! Then it grew.',
    ]);
    expect(match?.evidence).toBe('The admin moved to React in a month!');
    expect(Technologies.findTechnologies(['Built with Next.js', 'and more'])[0]?.evidence).toBe(
      'Built with Next.js',
    );
  });

  test('a long sentence is cut around the match, within the limit', () => {
    const text = `${'word '.repeat(120)}then Terraform ran ${'again '.repeat(120)}`;
    const passage = Technologies.passageAround(
      text,
      text.indexOf('Terraform'),
      text.indexOf('Terraform') + 9,
    );
    expect(passage.length).toBeLessThanOrEqual(Limits.bankLimits.evidence);
    expect(passage).toContain('Terraform');
    expect(passage.startsWith('…')).toBe(true);
    expect(passage.endsWith('…')).toBe(true);
  });
});

describe('the check of model names', () => {
  const texts = ['Ingest pipeline', 'Moved jobs onto temporal.io workflows with Postgres.'];

  test('keeps a catalog name whose name or alias stands in the text, with its passage', () => {
    expect(Technologies.checkedNames(['PostgreSQL'], texts)).toEqual([
      {
        key: 'postgresql',
        name: 'PostgreSQL',
        kind: 'database',
        evidence: 'Moved jobs onto temporal.io workflows with Postgres.',
      },
    ]);
  });

  test('keeps a name the catalog lacks only as the text writes it', () => {
    expect(Technologies.checkedNames(['Temporal.io'], texts)).toEqual([
      {
        key: 'temporalio',
        name: 'temporal.io',
        kind: null,
        evidence: 'Moved jobs onto temporal.io workflows with Postgres.',
      },
    ]);
  });

  test('drops each name that the text does not hold, so nothing is invented', () => {
    expect(
      Technologies.checkedNames(['Kafka', 'Kubernetes', 'Temporal Cloud', 'X', ''], texts),
    ).toEqual([]);
  });

  test('an exact alias keeps its case, and a name of no entry match stays out', () => {
    expect(Technologies.checkedNames(['Go'], ['We had to go fast.'])).toEqual([]);
    expect(Technologies.checkedNames(['Go'], ['A Go program.'])[0]?.key).toBe('go');
    expect(Technologies.checkedNames(['R'], ['We used R for the charts.'])).toEqual([]);
  });

  test('keeps each key once', () => {
    expect(Technologies.checkedNames(['Postgres', 'PostgreSQL', 'postgres'], texts)).toHaveLength(
      1,
    );
  });

  test('matches Effect only in software-engineering context or explicit Effect-TS wording', () => {
    expect(
      Technologies.checkedNames(['Effect'], ['Minimized side effect risk in production.']),
    ).toEqual([]);
    expect(
      Technologies.checkedNames(['Effect'], ['Built Effect APIs and Effect-TS services.'])[0]?.key,
    ).toBe('effect');
  });
});
