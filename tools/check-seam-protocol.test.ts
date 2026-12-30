import { expect, test } from 'bun:test';

import * as CheckSeamProtocol from '@tools/check-seam-protocol';

test('skips cleanly when the Spark seam harness script is absent', () => {
  const logs: string[] = [];
  const code = CheckSeamProtocol.runSeamProtocolCheck('/repo', {
    scriptPath: '/missing/check_seam_protocol.py',
    exists: () => false,
    log: (line) => logs.push(line),
  });
  expect(code).toBe(0);
  expect(logs[0]).toContain('not present');
});

test('runs both committed diff and dirty working-tree checks when present on Spark and fails closed on blocking findings', () => {
  const calls: string[][] = [];
  const okCode = CheckSeamProtocol.runSeamProtocolCheck('/repo', {
    scriptPath: '/spark/check_seam_protocol.py',
    pythonPath: '/spark/python',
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
    ['/spark/python', '/spark/check_seam_protocol.py', '--repo', '/repo', '--base', 'origin/main'],
    ['git', 'status', '--porcelain', '--untracked-files=no'],
    ['/spark/python', '/spark/check_seam_protocol.py', '--repo', '/repo', '--working-tree'],
  ]);

  const failCode = CheckSeamProtocol.runSeamProtocolCheck('/repo', {
    scriptPath: '/spark/check_seam_protocol.py',
    pythonPath: '/spark/python',
    exists: () => true,
    log: () => {},
    error: () => {},
    exec: () => ({ exitCode: 1, stdout: 'Seam Protocol Gate: FAIL', stderr: '' }),
  });
  expect(failCode).toBe(1);
});
