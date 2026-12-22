import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';

/**
 * Task times for `validate`. Nx writes a profile of each run when
 * `NX_PROFILE` names a file. This module reads those profiles and prints the
 * slowest tasks, so a slow run shows where its time went. See
 * docs/contributing/setup/checks.md#task-times.
 */

/** The folder for the profiles of one validate run. Git ignores it. */
const profileFolder = '.nx/workspace-data/validate';

/** One task, or one batch of tasks that Nx ran in one process, and its time. */
export type Timing = { name: string; seconds: number; status: string };

/** One complete event of an Nx profile, in Chrome trace format. */
type ProfileEvent = {
  ph?: string;
  name?: string;
  ts?: number;
  dur?: number;
  pid?: number;
  args?: { target?: { project?: string; target?: string }; status?: string };
};

/**
 * The profile file for step `index`, relative to the root. Nx resolves
 * `NX_PROFILE` against the workspace root. Any old file is removed, so a run
 * that writes no profile cannot show old times.
 */
export function profileFile(root: string, index: number) {
  const file = path.join(profileFolder, `profile-${index}.json`);
  mkdirSync(path.join(root, profileFolder), { recursive: true });
  rmSync(path.join(root, file), { force: true });
  return file;
}

/**
 * The timings in a parsed profile. Nx runs a batch target, such as `lint`, as
 * one process for many projects, and gives each task the time of the batch.
 * Such a batch counts once, so the list shows real time. A cache hit is never
 * part of a batch.
 */
export function timingsOf(events: ProfileEvent[]): Timing[] {
  const groups = new Map<string, ProfileEvent[]>();
  for (const event of events) {
    if (event.ph !== 'X' || !event.args?.target) {
      continue;
    }
    const status = event.args.status ?? 'unknown';
    const key = status.includes('cache')
      ? `${event.name} ${event.ts}`
      : [event.pid, event.ts, event.dur, event.args.target.target, status].join(' ');
    groups.set(key, [...(groups.get(key) ?? []), event]);
  }
  return [...groups.values()].map((group) => {
    const [first] = group;
    return {
      name:
        group.length === 1
          ? (first?.name ?? '?')
          : `${first?.args?.target?.target} (batch of ${group.length} projects)`,
      seconds: (first?.dur ?? 0) / 1_000_000,
      status: first?.args?.status ?? 'unknown',
    };
  });
}

/** The timings in the profile files under `root`. A missing file adds nothing. */
export function readTimings(root: string, files: string[]): Timing[] {
  return files.flatMap((file) => {
    const full = path.join(root, file);
    return existsSync(full) ? timingsOf(JSON.parse(readFileSync(full, 'utf-8'))) : [];
  });
}

const fromCache = (timing: Timing) => timing.status.includes('cache');

/** The lines that name the `count` slowest timings, slowest first. */
export function slowestReport(timings: Timing[], count = 10): string[] {
  if (timings.length === 0) {
    return [];
  }
  const cached = timings.filter(fromCache).length;
  const slowest = timings.toSorted((a, b) => b.seconds - a.seconds).slice(0, count);
  return [
    `Slowest tasks (${timings.length} timed, ${cached} from the cache):`,
    ...slowest.map((timing) => {
      const seconds = `${timing.seconds.toFixed(1)} s`.padStart(8);
      const note = timing.status === 'success' ? '' : `  [${timing.status}]`;
      return `${seconds}  ${timing.name}${note}`;
    }),
  ];
}
