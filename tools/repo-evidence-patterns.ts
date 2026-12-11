import path from 'node:path';

/*
 * Static file-filter sets, path-aware secret exclusions, and evidence category
 * patterns for `tools/repo-evidence.ts` and `tools/repo-evidence-git.ts`.
 * Adapted from ZhangJYe/repo-resume-miner (MIT) with strict secret-path
 * exclusion across both filesystem scans and git history reads.
 */

export const MAX_FILE_BYTES = 1_000_000;
export const MAX_MATCHES_PER_CATEGORY = 80;

const SECRET_DIRS = new Set([
  '.aws',
  '.azure',
  '.docker',
  '.gcp',
  '.gnupg',
  '.kube',
  '.secrets',
  '.ssh',
  '.terraform',
  'secrets',
]);

export const SKIP_DIRS = new Set([
  '.git',
  '.hg',
  '.svn',
  '.idea',
  '.vscode',
  '__pycache__',
  '.pytest_cache',
  '.mypy_cache',
  '.next',
  '.nuxt',
  '.turbo',
  '.nx',
  '.cache',
  '.wrangler',
  'node_modules',
  'dist',
  'build',
  'out-tsc',
  'target',
  'out',
  'coverage',
  'vendor',
  '.venv',
  'venv',
  ...SECRET_DIRS,
]);

export const TEXT_EXTS = new Set([
  '.py',
  '.java',
  '.go',
  '.js',
  '.jsx',
  '.ts',
  '.tsx',
  '.mjs',
  '.cjs',
  '.kt',
  '.kts',
  '.cpp',
  '.cc',
  '.c',
  '.h',
  '.hpp',
  '.rs',
  '.rb',
  '.php',
  '.cs',
  '.sql',
  '.md',
  '.txt',
  '.yaml',
  '.yml',
  '.json',
  '.jsonc',
  '.toml',
  '.ini',
  '.properties',
  '.xml',
  '.gradle',
  '.proto',
  '.graphql',
  '.gql',
  '.sh',
  '.dockerfile',
]);

export const LANG_BY_EXT: Readonly<Record<string, string>> = {
  '.py': 'Python',
  '.java': 'Java',
  '.go': 'Go',
  '.js': 'JavaScript',
  '.jsx': 'JavaScript',
  '.mjs': 'JavaScript',
  '.cjs': 'JavaScript',
  '.ts': 'TypeScript',
  '.tsx': 'TypeScript',
  '.kt': 'Kotlin',
  '.kts': 'Kotlin',
  '.cpp': 'C++',
  '.cc': 'C++',
  '.c': 'C/C++',
  '.rs': 'Rust',
  '.rb': 'Ruby',
  '.php': 'PHP',
  '.cs': 'C#',
  '.sql': 'SQL',
  '.md': 'Markdown',
  '.yaml': 'YAML',
  '.yml': 'YAML',
  '.json': 'JSON',
  '.toml': 'TOML',
};

export const IMPORTANT_FILES = new Set([
  'package.json',
  'pnpm-lock.yaml',
  'yarn.lock',
  'package-lock.json',
  'bun.lock',
  'requirements.txt',
  'pyproject.toml',
  'poetry.lock',
  'Pipfile',
  'Cargo.toml',
  'pom.xml',
  'build.gradle',
  'settings.gradle',
  'go.mod',
  'go.sum',
  'Dockerfile',
  'docker-compose.yml',
  'docker-compose.yaml',
  'compose.yml',
  'compose.yaml',
  'wrangler.toml',
  'wrangler.jsonc',
  'mise.toml',
  'README.md',
  'Makefile',
]);

const SECRET_FILE_NAMES = new Set([
  '.npmrc',
  '.netrc',
  '.pypirc',
  'credentials.json',
  'token.json',
  'kubeconfig',
  'id_rsa',
  'id_ed25519',
  'id_ecdsa',
  'id_dsa',
]);

const SECRET_FILE_PATTERNS: ReadonlyArray<RegExp> = [
  /^\.(?:ht|pg)pass(?:wd)?$/u,
  /^id_(?:rsa|ed25519|ecdsa|dsa)(?:\..+)?$/u,
  /^service[-_]?account.*\.json$/u,
  /(?:^|[-_.])(?:credentials?|secrets?)(?:[-_.]|$).*\.json$/u,
];

/** Negative git pathspecs preventing git rename/diff scans from opening secret blobs. */
export const GIT_SECRET_EXCLUDES: ReadonlyArray<string> = [
  ':(exclude).env',
  ':(exclude)*/.env',
  ':(exclude).env.*',
  ':(exclude)*/.env.*',
  ':(exclude).aws',
  ':(exclude)*/.aws',
  ':(exclude).docker',
  ':(exclude)*/.docker',
  ':(exclude).ssh',
  ':(exclude)*/.ssh',
  ':(exclude).gnupg',
  ':(exclude)*/.gnupg',
  ':(exclude).kube',
  ':(exclude)*/.kube',
  ':(exclude).azure',
  ':(exclude)*/.azure',
  ':(exclude).gcp',
  ':(exclude)*/.gcp',
  ':(exclude).secrets',
  ':(exclude)*/.secrets',
  ':(exclude)secrets',
  ':(exclude)*/secrets',
  ':(exclude).config/gcloud',
  ':(exclude)*/.config/gcloud',
  ':(exclude)*.pem',
  ':(exclude)*.key',
  ':(exclude)*.p12',
  ':(exclude)*.pfx',
  ':(exclude)*.jks',
  ':(exclude)*.kdbx',
  ':(exclude)*.gpg',
  ':(exclude)*.asc',
  ':(exclude).npmrc',
  ':(exclude)*/.npmrc',
  ':(exclude).netrc',
  ':(exclude)*/.netrc',
  ':(exclude)credentials.json',
  ':(exclude)*/credentials.json',
  ':(exclude)token.json',
  ':(exclude)*/token.json',
];

const SECRET_EXTS = new Set(['.pem', '.key', '.p12', '.pfx', '.jks', '.kdbx', '.gpg', '.asc']);

export const PATTERNS: Readonly<Record<string, ReadonlyArray<RegExp>>> = {
  api: [
    /@RestController\b/iu,
    /@Controller\b/iu,
    /\b(?:FastAPI|APIRouter|Hono|Express)\b/iu,
    /\b(?:router|app)\.(?:get|post|put|patch|delete)\s*\(/iu,
    /\bdefineRoute\b/iu,
    /\bgraphql\b/iu,
    /\btRPC\b/iu,
  ],
  data: [
    /\bCREATE TABLE\b/iu,
    /\bALTER TABLE\b/iu,
    /\bCREATE\s+(?:UNIQUE\s+)?INDEX\b/iu,
    /\b(?:drizzle|prisma|sqlalchemy|typeorm|knex|pgTable|sqliteTable)\b/iu,
    /\b(?:transaction|migrations?)\b/iu,
  ],
  cache: [
    /\b(?:redis|ioredis|upstash|memcached|Cacheable)\b/iu,
    /\b(?:ttl|stale-while-revalidate|cache-aside)\b/iu,
  ],
  queue: [
    /\b(?:kafka|rabbitmq|rocketmq|bullmq|celery|sqs|pubsub)\b/iu,
    /\b(?:producer|consumer|dead.?letter)\b/iu,
  ],
  reliability: [
    /(?:retry|retries|backoff|circuit.?breaker|idempoten|rate.?limit|advisory.?lock)/iu,
    /(?:fallback|rollback|timeout)/iu,
  ],
  ai_llm: [
    /\b(?:OpenAI|Anthropic|Gemini|Ollama|vLLM|LangChain|LlamaIndex|litellm)\b/iu,
    /\b(?:chat\.completions|responses\.create|generateObject|structured.?output)\b/iu,
  ],
  rag: [
    /(?:embedding|pgvector|vector.?store|retriever|rerank|bm25|hybrid.?search)/iu,
    /\b(?:faiss|milvus|chroma|pinecone|weaviate|qdrant)\b/iu,
  ],
  agent_tool_use: [
    /(?:function.?calling|tool.?call|ToolRegistry|ModelContextProtocol|subagent)/iu,
    /\b(?:planner|scratchpad|mcp)\b/iu,
  ],
  workflow: [/(?:workflow|\bDAG\b|state.?machine|orchestr|pipeline|\btemporal\b|\binngest\b)/iu],
  eval: [/\b(?:eval\w*|golden|benchmark|judge|regression|grounded)\b/iu],
  observability: [/(?:opentelemetry|prometheus|datadog|sentry|trace_id|structured.?log)/iu],
  frontend: [
    /\b(?:react-native|expo|next\/|@tanstack\/|tailwindcss|svelte|vue)\b/iu,
    /\baria-[a-z]+\b/iu,
  ],
  tests: [
    /\b(?:bun:test|vitest|jest|playwright|cypress|pytest|unittest)\b/iu,
    /\b(?:describe|it|test)\s*\(/iu,
    /\bfunc\s+Test[A-Z_]/u,
  ],
  infra: [
    /^\s*FROM\s+[\w./:-]+/iu,
    /\b(?:docker|kubernetes|terraform|wrangler|cloudflare|gitleaks)\b/iu,
    /\bkind:\s*Deployment\b/iu,
  ],
};

/**
 * Returns true when a relative file path should never be read (neither from
 * the filesystem nor from git history) because it may contain credentials.
 */
export function isSecretPath(relPath: string): boolean {
  const normalized = relPath.replaceAll('\\', '/').replace(/^\.\//u, '');
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) {
    return false;
  }
  const lowerSegments = segments.map((segment) => segment.toLowerCase());
  const dirSegments = lowerSegments.slice(0, -1);
  if (dirSegments.some((segment) => SECRET_DIRS.has(segment))) {
    return true;
  }
  for (let index = 0; index < dirSegments.length - 1; index += 1) {
    if (dirSegments[index] === '.config' && dirSegments[index + 1] === 'gcloud') {
      return true;
    }
  }
  const baseName = lowerSegments.at(-1) ?? '';
  if (SECRET_FILE_NAMES.has(baseName)) {
    return true;
  }
  if (SECRET_FILE_PATTERNS.some((pattern) => pattern.test(baseName))) {
    return true;
  }
  if (SECRET_EXTS.has(path.posix.extname(baseName))) {
    return true;
  }
  if (/^\.env(?:\.|$)/u.test(baseName)) {
    return !/\.(?:example|sample|template)$/u.test(baseName);
  }
  return false;
}
