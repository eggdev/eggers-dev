import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import * as AgentHooksPayload from '@tools/agent-hooks/payload';
import type { HookContext, Outcome, Payload, Run } from '@tools/agent-hooks/payload';

/**
 * Before an edit to a UI source file, injects a compact surface-scoped design
 * context brief as non-blocking `additionalContext`. Deduplicates per session,
 * repository root, surface, and platform so repeated edits stay quiet.
 */

export type UiEditTarget = {
  readonly surface: string;
  readonly platform: 'web' | 'native' | 'all';
};

const skippedFile = /\.(?:test|spec|meta|stories)\.[^/]+$/u;

const targetPatterns: ReadonlyArray<{
  readonly pattern: RegExp;
  readonly toTarget: (match: RegExpExecArray) => UiEditTarget;
}> = [
  {
    pattern: /^features\/([^/]+)\/web\/.+\.(?:ts|tsx|css)$/u,
    toTarget: (match) => ({ surface: match[1] ?? 'shell', platform: 'web' }),
  },
  {
    pattern: /^features\/([^/]+)\/native\/.+\.(?:ts|tsx)$/u,
    toTarget: (match) => ({ surface: match[1] ?? 'shell', platform: 'native' }),
  },
  {
    pattern: /^apps\/(?:web|[^/]+-web)\/src\/.+\.(?:ts|tsx|css)$/u,
    toTarget: () => ({ surface: 'shell', platform: 'web' }),
  },
  {
    pattern: /^apps\/(?:native|[^/]+-native)\/src\/.+\.(?:ts|tsx)$/u,
    toTarget: () => ({ surface: 'shell', platform: 'native' }),
  },
  {
    pattern: /^packages\/design-system\/ui\/web\/.+\.(?:ts|tsx|css)$/u,
    toTarget: () => ({ surface: 'design-system', platform: 'web' }),
  },
  {
    pattern: /^packages\/design-system\/ui\/native\/.+\.(?:ts|tsx)$/u,
    toTarget: () => ({ surface: 'design-system', platform: 'native' }),
  },
  {
    pattern: /^packages\/design-system\/ui\/.+\.(?:ts|tsx|css)$/u,
    toTarget: () => ({ surface: 'design-system', platform: 'all' }),
  },
];

/** Resolves the first edited UI source file to its design context surface and platform. */
export function uiEditTarget(files: ReadonlyArray<string>): UiEditTarget | null {
  for (const file of files) {
    if (file.endsWith('/.gitkeep') || skippedFile.test(file)) {
      continue;
    }
    for (const entry of targetPatterns) {
      const match = entry.pattern.exec(file);
      if (match) {
        return entry.toTarget(match);
      }
    }
  }
  return null;
}

function markerPathFor(
  cacheDir: string,
  sessionId: string,
  root: string,
  target: UiEditTarget,
): string {
  const hash = createHash('sha256')
    .update(`${sessionId}|${root}|${target.surface}|${target.platform}`)
    .digest('hex')
    .slice(0, 24);
  return path.join(cacheDir, hash);
}

/**
 * Non-blocking PreToolUse hook that returns compiled design context before a
 * UI edit. Returns empty output on non-UI edits, missing genome/CLI, repeats
 * in the same session, or compiler errors.
 */
export function injectDesignContext(
  payload: Payload,
  context: HookContext,
  deps: { runner?: Run; cacheDir?: string } = {},
): Outcome {
  const files = AgentHooksPayload.editedFiles(payload, context.root);
  const target = uiEditTarget(files);
  if (!target) {
    return { exitCode: 0 };
  }
  if (
    !existsSync(path.join(context.root, 'docs/design/genome.md')) ||
    !existsSync(path.join(context.root, 'apps/cli/src/main.ts'))
  ) {
    return { exitCode: 0 };
  }
  const sessionId = typeof payload.session_id === 'string' ? payload.session_id.trim() : '';
  const cacheDir = deps.cacheDir ?? path.join(tmpdir(), 'clutch-design-context-hooks');
  const marker = sessionId ? markerPathFor(cacheDir, sessionId, context.root, target) : null;
  if (marker && existsSync(marker)) {
    return { exitCode: 0 };
  }
  const runner = deps.runner ?? AgentHooksPayload.run;
  const result = runner(
    [
      'bun',
      'apps/cli/src/main.ts',
      'design',
      'context',
      '--surface',
      target.surface,
      '--platform',
      target.platform,
      '--task',
      'edit',
    ],
    context.root,
  );
  if (result.exitCode !== 0 || !result.output.trim()) {
    return { exitCode: 0 };
  }
  if (marker) {
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(marker, '');
  }
  return {
    exitCode: 0,
    stdout: `${JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        additionalContext: result.output.trim(),
      },
    })}\n`,
  };
}
