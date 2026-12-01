export type Result = { ok: boolean; out: string; err: string };

/**
 * Runs a command. `inherit` shows its output as it runs, for a push that runs
 * the hooks. `env` adds variables, such as another `GH_TOKEN` for one call.
 */
export type Run = (
  command: Array<string>,
  options?: { inherit?: boolean; env?: Record<string, string> },
) => Promise<Result>;
