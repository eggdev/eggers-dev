import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import nodePath from 'node:path';

import * as DevModel from '@/dev-model';

test('a dev run calls no model and starts no remote AI session, unless workers-ai or loopback openai opts in', () => {
  for (const provider of [undefined, 'anthropic', 'something', 'openai']) {
    expect(DevModel.devProvider({ MODEL_PROVIDER: provider })).toBe('off');
    expect(DevModel.devModelFlags({ MODEL_PROVIDER: provider })).toEqual(['--local']);
  }
  expect(
    DevModel.devProvider({
      MODEL_PROVIDER: 'openai',
      OPENAI_BASE_URL: 'https://api.openai.com/v1',
    }),
  ).toBe('off');
  expect(
    DevModel.devProvider({
      MODEL_PROVIDER: 'openai',
      OPENAI_BASE_URL: 'http://127.0.0.1:8092/v1',
    }),
  ).toBe('openai');
  expect(
    DevModel.devModelFlags({
      MODEL_PROVIDER: 'openai',
      OPENAI_BASE_URL: 'http://127.0.0.1:8092/v1',
    }),
  ).toEqual([
    '--local',
    '--var',
    'OPENAI_BASE_URL:http://127.0.0.1:8092/v1',
    '--var',
    'MODEL_FALLBACK_PROVIDER:off',
  ]);
  expect(DevModel.devProvider({ MODEL_PROVIDER: 'workers-ai' })).toBe('workers-ai');
  expect(DevModel.devModelFlags({ MODEL_PROVIDER: 'workers-ai' })).toEqual([]);
});

test('a dev run disables Laya unless DECISION_PROVIDER=laya and LAYA_BASE_URL are set', () => {
  expect(DevModel.devDecisionProvider({})).toBe('off');
  expect(DevModel.devDecisionProvider({ DECISION_PROVIDER: 'laya' })).toBe('off');
  expect(DevModel.devDecisionProvider({ DECISION_PROVIDER: 'laya', LAYA_BASE_URL: '   ' })).toBe(
    'off',
  );
  expect(DevModel.devDecisionProvider({ LAYA_BASE_URL: 'http://127.0.0.1:8000' })).toBe('off');
  expect(
    DevModel.devDecisionProvider({
      DECISION_PROVIDER: 'laya',
      LAYA_BASE_URL: 'http://127.0.0.1:8000',
    }),
  ).toBe('laya');
});

test('apps/api/wrangler.jsonc declares LAYA_BASE_URL so local wrangler dev forwards it', () => {
  const raw = readFileSync(nodePath.join(import.meta.dirname, '../wrangler.jsonc'), 'utf-8');
  const parsed = Bun.JSONC.parse(raw) as { vars?: globalThis.Record<string, string> };
  expect(parsed.vars?.['DECISION_PROVIDER']).toBe('laya');
  expect(parsed.vars?.['LAYA_BASE_URL']).toBe('');
});
