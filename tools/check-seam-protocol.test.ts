import { expect, test } from 'bun:test';
import path from 'node:path';

import * as CheckSeamProtocol from '@tools/check-seam-protocol';

test('fails closed when the vendored seam protocol checker is absent', () => {
  const errors: string[] = [];
  const code = CheckSeamProtocol.runSeamProtocolCheck('/repo', {
    scriptPath: '/missing/check_seam_protocol.py',
    exists: () => false,
    error: (line) => errors.push(line),
  });
  expect(code).toBe(1);
  expect(errors[0]).toContain('not found');
});

test('resolves the vendored tools/check_seam_protocol.py via python3 by default', () => {
  const calls: string[][] = [];
  const code = CheckSeamProtocol.runSeamProtocolCheck('/repo', {
    base: 'origin/main',
    exists: (file) => file === path.resolve('/repo', 'tools/check_seam_protocol.py'),
    log: () => {},
    exec: (cmd) => {
      calls.push(cmd);
      if (cmd[0] === 'git') {
        return { exitCode: 0, stdout: '', stderr: '' };
      }
      return { exitCode: 0, stdout: 'Seam Protocol Gate: PASS', stderr: '' };
    },
  });
  expect(code).toBe(0);
  expect(calls).toEqual([
    [
      'python3',
      path.resolve('/repo', 'tools/check_seam_protocol.py'),
      '--repo',
      '/repo',
      '--base',
      'origin/main',
    ],
    ['git', 'status', '--porcelain', '--untracked-files=no'],
  ]);
});

test('runs both committed diff and dirty working-tree checks and fails closed on blocking findings', () => {
  const calls: string[][] = [];
  const okCode = CheckSeamProtocol.runSeamProtocolCheck('/repo', {
    scriptPath: '/repo/tools/check_seam_protocol.py',
    pythonPath: 'python3',
    base: 'origin/main',
    exists: () => true,
    log: () => {},
    exec: (cmd) => {
      calls.push(cmd);
      if (cmd[0] === 'git') {
        return { exitCode: 0, stdout: ' M apps/api/src/server.ts', stderr: '' };
      }
      return { exitCode: 0, stdout: 'Seam Protocol Gate: PASS', stderr: '' };
    },
  });
  expect(okCode).toBe(0);
  expect(calls).toEqual([
    ['python3', '/repo/tools/check_seam_protocol.py', '--repo', '/repo', '--base', 'origin/main'],
    ['git', 'status', '--porcelain', '--untracked-files=no'],
    ['python3', '/repo/tools/check_seam_protocol.py', '--repo', '/repo', '--working-tree'],
  ]);

  const failCode = CheckSeamProtocol.runSeamProtocolCheck('/repo', {
    scriptPath: '/repo/tools/check_seam_protocol.py',
    pythonPath: 'python3',
    exists: () => true,
    log: () => {},
    error: () => {},
    exec: () => ({ exitCode: 1, stdout: 'Seam Protocol Gate: FAIL', stderr: '' }),
  });
  expect(failCode).toBe(1);
});

test('executes the vendored check_seam_protocol.py cleanly via python3 against this repo', () => {
  const logs: string[] = [];
  const errors: string[] = [];
  const code = CheckSeamProtocol.runSeamProtocolCheck(process.cwd(), {
    log: (line) => logs.push(line),
    error: (line) => errors.push(line),
  });
  expect(errors).toEqual([]);
  expect(code).toBe(0);
  expect(logs[0]).toContain('Seam Protocol Gate: PASS');
});
