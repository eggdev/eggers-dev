import { existsSync } from 'node:fs';

/**
 * Runs the Spark host monorepo seam protocol gate
 * (`/home/clydeedgar/models/agent-lab/harness/check_seam_protocol.py`) when
 * present on the machine. Skips cleanly on ephemeral/hosted runners where
 * `agent-lab` is not mounted.
 */
export const defaultSeamScript = '/home/clydeedgar/models/agent-lab/harness/check_seam_protocol.py';
const defaultVenvPython = '/home/clydeedgar/models/agent-lab/.venv/bin/python';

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
  const res = Bun.spawnSync(command, { cwd, stdout: 'pipe', stderr: 'pipe' });
  return {
    exitCode: res.exitCode,
    stdout: res.stdout.toString().trim(),
    stderr: res.stderr.toString().trim(),
  };
}

function hasUncommittedChanges(root: string, exec: NonNullable<SeamRunOptions['exec']>): boolean {
  const status = exec(['git', 'status', '--porcelain', '--untracked-files=no'], root);
  return status.exitCode === 0 && status.stdout !== '';
}

export function runSeamProtocolCheck(root: string, options: SeamRunOptions = {}): number {
  const scriptPath = options.scriptPath ?? defaultSeamScript;
  const checkExists = options.exists ?? existsSync;
  const log = options.log ?? console.log;
  const error = options.error ?? console.error;
  const exec = options.exec ?? defaultExec;

  if (!checkExists(scriptPath)) {
    log('Seam protocol gate: Spark agent-lab harness is not present on this machine; skipping.');
    return 0;
  }

  const python =
    options.pythonPath ?? (checkExists(defaultVenvPython) ? defaultVenvPython : 'python3');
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
