import { expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import {
  journeyWorkers,
  loadAdjustedParallel,
  localNxCacheEnv,
  withHostSlot,
} from '@tools/host-gate';

test('withHostSlot bypasses locking in GitHub Actions or when CLUTCH_HOST_GATE=off', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'host-gate-bypass-'));
  try {
    writeFileSync(path.join(dir, 'validate-0.lock'), `${process.pid}\n`);
    const a = await withHostSlot('validate', 1, () => Promise.resolve('ci'), {
      dir,
      env: { GITHUB_ACTIONS: 'true' },
    });
    const b = await withHostSlot('validate', 1, () => Promise.resolve('off'), {
      dir,
      env: { CLUTCH_HOST_GATE: 'off' },
    });
    expect([a, b]).toEqual(['ci', 'off']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('withHostSlot acquires a slot, reclaims stale PID locks, waits on live locks, and cleans up on throw', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'host-gate-lock-'));
  try {
    writeFileSync(path.join(dir, 'validate-0.lock'), '999999\n');
    let insideLockText = '';
    await expect(
      withHostSlot(
        'validate',
        1,
        () => {
          insideLockText = readFileSync(path.join(dir, 'validate-0.lock'), 'utf-8').trim();
          return Promise.reject(new Error('boom'));
        },
        { dir, env: {} },
      ),
    ).rejects.toThrow('boom');
    expect(insideLockText).toBe(String(process.pid));
    expect(existsSync(path.join(dir, 'validate-0.lock'))).toBe(false);

    // Live lock on slot 0 causes wait once, then acquires once removed.
    writeFileSync(path.join(dir, 'journeys-0.lock'), `${process.pid}\n`);
    const logs: Array<string> = [];
    let waits = 0;
    const result = await withHostSlot('journeys', 1, () => Promise.resolve(42), {
      dir,
      env: {},
      log: (line) => logs.push(line),
      pollMs: 1,
      wait: () => {
        waits += 1;
        rmSync(path.join(dir, 'journeys-0.lock'));
        return Promise.resolve();
      },
    });
    expect(result).toBe(42);
    expect(waits).toBe(1);
    expect(logs).toEqual(['Waiting for host journeys slot (1 active)...']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('loadAdjustedParallel scales down only on local hosts when 1m load crosses thresholds', () => {
  expect(loadAdjustedParallel(12, 20, 4, {})).toBe(12);
  expect(loadAdjustedParallel(12, 20, 12, {})).toBe(6);
  expect(loadAdjustedParallel(12, 20, 20, {})).toBe(4);
  expect(loadAdjustedParallel(4, 20, 30, {})).toBe(2);
  expect(loadAdjustedParallel(12, 6, 30, { GITHUB_ACTIONS: 'true' })).toBe(12);
});

test('only the full GitHub Actions suite defaults to one worker per core, at most six', () => {
  const actions = { GITHUB_ACTIONS: 'true' };
  expect(journeyWorkers('--all', actions, 2)).toBe(2);
  expect(journeyWorkers('--all', actions, 6)).toBe(6);
  expect(journeyWorkers('--all', actions, 20)).toBe(6);
  expect(journeyWorkers('--all', { CI: '1' }, 20)).toBe(1);
  for (const mode of ['--production', '--hunt', 'studio-open']) {
    expect(journeyWorkers(mode, actions, 6)).toBe(1);
  }
});

test('JOURNEY_WORKERS overrides the default and rejects invalid counts', () => {
  expect(journeyWorkers('--all', { GITHUB_ACTIONS: 'true', JOURNEY_WORKERS: '1' }, 6)).toBe(1);
  expect(journeyWorkers('studio-open', { JOURNEY_WORKERS: '3' }, 6)).toBe(3);
  for (const value of ['', '0', '-1', '1.5', 'NaN', 'Infinity']) {
    expect(() => journeyWorkers('--all', { JOURNEY_WORKERS: value })).toThrow('JOURNEY_WORKERS');
  }
});

test('localNxCacheEnv reads token when healthy and falls back cleanly otherwise', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'host-gate-cache-'));
  try {
    const tokenFile = path.join(dir, 'token');
    mkdirSync(dir, { recursive: true });
    expect(await localNxCacheEnv({}, { tokenFile, probe: () => Promise.resolve(true) })).toEqual(
      {},
    );

    writeFileSync(tokenFile, 'tok-abc\n');
    expect(
      await localNxCacheEnv(
        {},
        { tokenFile, url: 'http://127.0.0.1:4190', probe: () => Promise.resolve(true) },
      ),
    ).toEqual({
      NX_SELF_HOSTED_REMOTE_CACHE_SERVER: 'http://127.0.0.1:4190',
      NX_SELF_HOSTED_REMOTE_CACHE_ACCESS_TOKEN: 'tok-abc',
    });
    expect(await localNxCacheEnv({}, { tokenFile, probe: () => Promise.resolve(false) })).toEqual(
      {},
    );
    expect(
      await localNxCacheEnv(
        { NX_SELF_HOSTED_REMOTE_CACHE_SERVER: 'http://already' },
        { tokenFile, probe: () => Promise.resolve(true) },
      ),
    ).toEqual({});
    expect(
      await localNxCacheEnv(
        { CLUTCH_LOCAL_NX_CACHE: 'off' },
        { tokenFile, probe: () => Promise.resolve(true) },
      ),
    ).toEqual({});
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
