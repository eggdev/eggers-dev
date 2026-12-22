import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

type WranglerConfig = {
  readonly name: string;
  readonly vars?: Readonly<globalThis.Record<string, unknown>>;
  readonly routes?: ReadonlyArray<{
    readonly pattern: string;
    readonly custom_domain?: boolean;
    readonly zone_name?: string;
  }>;
  readonly observability?: { readonly enabled?: boolean };
  readonly durable_objects?: {
    readonly bindings?: ReadonlyArray<{ readonly name: string; readonly class_name: string }>;
  };
  readonly migrations?: ReadonlyArray<{
    readonly tag: string;
    readonly new_sqlite_classes?: ReadonlyArray<string>;
  }>;
};

const readWrangler = (rel: string): WranglerConfig =>
  Bun.JSONC.parse(
    readFileSync(path.resolve(import.meta.dir, '../../..', rel), 'utf-8'),
  ) as WranglerConfig;

test('API Worker keeps its Wrangler identity and disables destructive sync log retention', () => {
  const api = readWrangler('apps/api/wrangler.jsonc');
  expect(api.name).toBe('eggers-dev-api');
  expect(api.vars?.['SYNC_LOG_KEEP_DAYS']).toBeUndefined();
  expect(api.durable_objects?.bindings).toEqual([
    { name: 'SPACE', class_name: 'Space' },
    { name: 'LAYA', class_name: 'Laya' },
  ]);
  expect(api.migrations).toEqual([
    { tag: 'v1', new_sqlite_classes: ['Api'] },
    { tag: 'v2', new_sqlite_classes: ['Space'] },
    { tag: 'v3', new_sqlite_classes: ['Laya'] },
  ]);
});

test('web Worker keeps eggers-dev identity, custom domain, canonical origin, and observability', () => {
  const web = readWrangler('apps/web/wrangler.jsonc');
  expect(web.name).toBe('eggers-dev');
  expect(web.routes).toContainEqual({ pattern: 'eggers.dev', custom_domain: true });
  expect(web.routes).toContainEqual({ pattern: 'eggers.dev/*', zone_name: 'eggers.dev' });
  expect(web.vars?.['SITE_ORIGIN']).toBe('https://eggers.dev');
  expect(web.observability?.enabled).toBe(true);
});
