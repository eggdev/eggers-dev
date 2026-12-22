import * as Technologies from '@repo/bank/contract/technologies';
import * as GithubSecretPath from '@repo/bank/service/github-secret-path';

/** One regular file entry from the GitHub git tree, pinned to its immutable blob SHA. */
export type GithubTreeBlob = {
  readonly path: string;
  readonly sha: string;
};

/** One non-secret file excerpt fetched from a repository's default branch. */
export type GithubFileExcerpt = {
  readonly path: string;
  readonly content: string;
};

const maxFetchedFiles = 8;

const langByExt: Readonly<globalThis.Record<string, string>> = {
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.js': 'JavaScript',
  '.jsx': 'JavaScript',
  '.mjs': 'JavaScript',
  '.cjs': 'JavaScript',
  '.py': 'Python',
  '.go': 'Go',
  '.rs': 'Rust',
  '.java': 'Java',
  '.kt': 'Kotlin',
  '.rb': 'Ruby',
  '.php': 'PHP',
  '.cs': 'C#',
  '.cpp': 'C++',
  '.c': 'C',
  '.swift': 'Swift',
  '.sql': 'SQL',
};

const packageAliases: Readonly<globalThis.Record<string, string>> = {
  react: 'React',
  'react-native': 'React Native',
  next: 'Next.js',
  expo: 'Expo',
  tailwindcss: 'Tailwind CSS',
  typescript: 'TypeScript',
  effect: 'Effect',
  prisma: 'Prisma',
  '@prisma/client': 'Prisma',
  pg: 'PostgreSQL',
  postgres: 'PostgreSQL',
  ioredis: 'Redis',
  redis: 'Redis',
  '@upstash/redis': 'Redis',
  stripe: 'Stripe',
  '@supabase/supabase-js': 'Supabase',
  '@clerk/nextjs': 'Clerk',
  '@clerk/backend': 'Clerk',
  graphql: 'GraphQL',
  '@apollo/client': 'GraphQL',
  hono: 'Hono',
  express: 'Express',
  fastify: 'Fastify',
  vitest: 'Vitest',
  playwright: 'Playwright',
  '@playwright/test': 'Playwright',
  wrangler: 'Cloudflare Workers',
  '@cloudflare/workers-types': 'Cloudflare Workers',
  '@modelcontextprotocol/sdk': 'MCP',
  'posthog-js': 'PostHog',
  'posthog-node': 'PostHog',
  '@sentry/nextjs': 'Sentry',
  '@sentry/node': 'Sentry',
  '@tanstack/react-query': 'TanStack Query',
  '@mastra/core': 'Mastra',
  zod: 'Zod',
  fastapi: 'FastAPI',
  django: 'Django',
  sqlalchemy: 'SQLAlchemy',
  pytest: 'pytest',
};

/** Selects up to 8 high-signal non-secret regular files from a tree, preserving immutable SHAs. */
export function selectImportantBlobs(
  blobs: ReadonlyArray<GithubTreeBlob>,
): ReadonlyArray<GithubTreeBlob> {
  const safe = blobs.filter(
    (entry) =>
      !GithubSecretPath.isSkippedTreePath(entry.path) &&
      !GithubSecretPath.isGithubSecretPath(entry.path),
  );
  const picked: GithubTreeBlob[] = [];
  const seen = new Set<string>();
  const add = (candidate: GithubTreeBlob | undefined) => {
    if (candidate && !seen.has(candidate.path) && picked.length < maxFetchedFiles) {
      seen.add(candidate.path);
      picked.push(candidate);
    }
  };
  add(safe.find((entry) => /^readme\.md$/iu.test(entry.path)));
  add(safe.find((entry) => entry.path === 'package.json'));
  add(
    safe.find((entry) =>
      ['pyproject.toml', 'Cargo.toml', 'go.mod', 'requirements.txt'].includes(entry.path),
    ),
  );
  const workspaces = safe
    .filter((entry) => /^(?:apps|packages|services)\/[^/]+\/package\.json$/u.test(entry.path))
    .toSorted((a, b) => a.path.localeCompare(b.path))
    .slice(0, 3);
  for (const workspace of workspaces) {
    add(workspace);
  }
  add(safe.find((entry) => /^\.github\/workflows\/[^/]+\.ya?ml$/u.test(entry.path)));
  add(
    safe.find((entry) =>
      /(?:^|\/)(?:wrangler\.(?:jsonc?|toml)|Dockerfile|docker-compose\.ya?ml|prisma\/schema\.prisma|supabase\/config\.toml|mise\.toml)$/u.test(
        entry.path,
      ),
    ),
  );
  return picked;
}

/** Extracts canonical technology names from manifests, language counts, and file excerpts. */
export function detectManifestTechnologies(
  files: ReadonlyArray<GithubFileExcerpt>,
  languages: ReadonlyArray<{ readonly language: string; readonly count: number }>,
  topics: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const found = new Map<string, string>();
  const record = (raw: string) => {
    const mapped = packageAliases[raw.toLowerCase()] ?? raw;
    const entry = Technologies.catalogEntryOf(mapped);
    if (entry && !found.has(entry.key)) {
      found.set(entry.key, entry.name);
    }
  };
  for (const { language } of languages.slice(0, 6)) {
    record(language);
  }
  for (const topic of topics) {
    record(topic);
  }
  for (const file of files) {
    if (file.path === 'package.json' || file.path.endsWith('/package.json')) {
      try {
        const parsed: unknown = JSON.parse(file.content);
        if (typeof parsed === 'object' && parsed !== null) {
          for (const key of ['dependencies', 'devDependencies']) {
            const deps: unknown = Reflect.get(parsed, key);
            if (typeof deps === 'object' && deps !== null) {
              for (const dep of Object.keys(deps)) {
                record(dep);
              }
            }
          }
        }
      } catch {
        // Malformed or truncated manifest falls back to text matching below.
      }
    }
    for (const match of Technologies.findTechnologies([file.content])) {
      if (!found.has(match.key)) {
        found.set(match.key, match.name);
      }
    }
  }
  return [...found.values()].toSorted((a, b) => a.localeCompare(b));
}

/** Summarizes top-level directories and source language counts from non-secret blob paths. */
export function summarizeTree(paths: ReadonlyArray<string>) {
  const dirs = new Map<string, number>();
  const langs = new Map<string, number>();
  for (const entry of paths) {
    const slash = entry.indexOf('/');
    const top = slash === -1 ? '(root)' : entry.slice(0, slash);
    dirs.set(top, (dirs.get(top) ?? 0) + 1);
    const dot = entry.lastIndexOf('.');
    const ext = dot <= entry.lastIndexOf('/') ? '' : entry.slice(dot).toLowerCase();
    const lang = langByExt[ext];
    if (lang) {
      langs.set(lang, (langs.get(lang) ?? 0) + 1);
    }
  }
  const topDirectories = [...dirs.entries()]
    .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)
    .map(([dir, count]) => ({ dir, count }));
  const languages = [...langs.entries()]
    .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([language, count]) => ({ language, count }));
  return { topDirectories, languages };
}
