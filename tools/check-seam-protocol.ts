import { existsSync } from 'node:fs';
import path from 'node:path';

/**
 * Runs the vendored monorepo seam protocol gate (`tools/check_seam_protocol.py`)
 * via `python3`, failing closed if the checker or Python runtime is missing.
 */
export const defaultSeamScript = 'tools/check_seam_protocol.py';

export type SeamRunOptions = {
  readonly scriptPath?: string;
  readonly pythonPath?: string;
  readonly base?: string;
  readonly exists?: (file: string) => boolean;
  readonly exec?: (
    command: string[],
    cwd: string,
  ) => { exitCode: number; stdout: string; stderr: string };
  readonly log?: (line: string) => void;
  readonly error?: (line: string) => void;
};

function defaultExec(command: string[], cwd: string) {
  try {
    const res = Bun.spawnSync(command, { cwd, stdout: 'pipe', stderr: 'pipe' });
    return {
      exitCode: res.exitCode,
      stdout: res.stdout.toString().trim(),
      stderr: res.stderr.toString().trim(),
    };
  } catch (error) {
    return {
      exitCode: 1,
      stdout: '',
      stderr: error instanceof Error ? error.message : String(error),
    };
  }
}

function hasUncommittedChanges(root: string, exec: NonNullable<SeamRunOptions['exec']>): boolean {
  const status = exec(['git', 'status', '--porcelain', '--untracked-files=no'], root);
  return status.exitCode === 0 && status.stdout !== '';
}

export function runSeamProtocolCheck(root: string, options: SeamRunOptions = {}): number {
  const rawScript = options.scriptPath ?? defaultSeamScript;
  const scriptPath = path.isAbsolute(rawScript) ? rawScript : path.resolve(root, rawScript);
  const checkExists = options.exists ?? existsSync;
  const log = options.log ?? console.log;
  const error = options.error ?? console.error;
  const exec = options.exec ?? defaultExec;

  if (!checkExists(scriptPath)) {
    error(`Seam protocol gate failed: vendored checker not found at ${scriptPath}.`);
    return 1;
  }

  const python = options.pythonPath ?? 'python3';
  const baseArgs = options.base?.trim() ? ['--base', options.base.trim()] : [];
  const committed = exec([python, scriptPath, '--repo', root, ...baseArgs], root);
  if (committed.stdout) {
    log(committed.stdout);
  }
  if (committed.exitCode !== 0) {
    if (committed.stderr) {
      error(committed.stderr);
    }
    return committed.exitCode;
  }

  if (hasUncommittedChanges(root, exec)) {
    const working = exec([python, scriptPath, '--repo', root, '--working-tree'], root);
    if (working.stdout) {
      log(working.stdout);
    }
    if (working.exitCode !== 0) {
      if (working.stderr) {
        error(working.stderr);
      }
      return working.exitCode;
    }
  }
  return 0;
}

if (import.meta.main) {
  process.exitCode = runSeamProtocolCheck(
    process.cwd(),
    process.env['CHECK_BASE'] ? { base: process.env['CHECK_BASE'] } : {},
  );
}
