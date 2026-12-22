#!/usr/bin/env node
// The `tsrs-guard` command that Nx's TypeScript plugin and the checks call:
// tsrs, the Rust port of the TypeScript 7.1 compiler.
//
// TypeScript 7.0, and @typescript/native-preview with it, chose the module
// specifier of an inferred type in a random order. A run could write
// `import("@repo/account/dist/Cause")` into a declaration file for a type of
// `effect`. That path resolves to nothing, so every reader of the file saw
// `any`, and typecheck failed at random. 7.1 writes `import("effect/Cause")`.
//
// After a build, this command also reads the declaration files that the
// project wrote, and fails on an `@repo/` or `@features/` import that names
// no file, so a compiler that writes one again fails here, every time.
// See docs/contributing/setup/checks.md#typescript.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);

/** The launcher of the tsrs package, which runs the binary of this platform. */
function compiler() {
  try {
    return path.join(path.dirname(require.resolve('tsrs/package.json')), 'bin', 'tsrs');
  } catch {
    console.error('tsrs-guard: tsrs is not installed. Run bun install.');
    process.exit(1);
  }
}

const root = path.resolve(import.meta.dirname, '..', '..');
const workspaces = { '@repo': 'packages', '@features': 'features' };
const extensions = ['', '.ts', '.tsx', '.d.ts', '/index.ts', '.json'];

/** Whether a workspace import names a file, as the `paths` of tsconfig.base.json map it. */
export function resolves(specifier, exists = existsSync) {
  const [scope, name, ...rest] = specifier.split('/');
  const folder = workspaces[scope];
  if (!folder || !name) {
    return true;
  }
  const file = path.join(root, folder, name, ...rest);
  return extensions.some((extension) => exists(file + extension));
}

/** The workspace imports of one declaration file that name no file. */
export function strayImports(text, exists = existsSync) {
  const found = [];
  for (const match of text.matchAll(/import\("((?:@repo|@features)\/[^"]+)"\)/gu)) {
    if (!resolves(match[1], exists)) {
      found.push(match[1]);
    }
  }
  return found;
}

function declarations(folder, found = []) {
  if (!existsSync(folder)) {
    return found;
  }
  for (const entry of readdirSync(folder)) {
    const file = path.join(folder, entry);
    if (statSync(file).isDirectory()) {
      declarations(file, found);
    } else if (entry.endsWith('.d.ts')) {
      found.push(file);
    }
  }
  return found;
}

if (import.meta.main) {
  const run = spawnSync(process.execPath, [compiler(), ...process.argv.slice(2)], {
    stdio: 'inherit',
  });
  if (run.status !== 0) {
    process.exit(run.status ?? 1);
  }
  const stray = declarations(path.join(process.cwd(), 'out-tsc')).flatMap((file) =>
    strayImports(readFileSync(file, 'utf-8')).map(
      (specifier) => `${path.relative(root, file)}: import("${specifier}")`,
    ),
  );
  if (stray.length > 0) {
    console.error(
      [
        'tsrs-guard: a declaration file imports a workspace path that names no file. Its readers would see `any`.',
        ...stray,
      ].join('\n'),
    );
    process.exit(1);
  }
}
