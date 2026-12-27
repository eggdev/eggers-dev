import { afterEach, beforeEach } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** Each test gets an isolated local CI and deploy state directory. */
export function useStateHome() {
  let stateDir = '';
  const saved = process.env['XDG_STATE_HOME'];
  beforeEach(async () => {
    stateDir = await mkdtemp(path.join(tmpdir(), 'local-ci-state-'));
    process.env['XDG_STATE_HOME'] = stateDir;
  });
  afterEach(async () => {
    if (saved === undefined) {
      delete process.env['XDG_STATE_HOME'];
    } else {
      process.env['XDG_STATE_HOME'] = saved;
    }
    await rm(stateDir, { recursive: true, force: true });
  });

  return () => stateDir;
}
