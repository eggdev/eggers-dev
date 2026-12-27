/**
 * The known technologies: languages, frameworks, databases, clouds and
 * tools, each with its key, its display name, its kind and its aliases. The
 * matcher of `technologies.ts` finds them in the text of a project, and the
 * project screen offers them as the owner types.
 *
 * An alias matches in any case, on word boundaries. An alias that starts
 * with `~` is a related product, not a way to write the name: EKS, GKE and
 * AKS are each a Kubernetes, and OpenSearch is a fork of Elasticsearch. It
 * goes to `related`. It matches as an alias does, so a posting that asks for
 * Kubernetes matches a bank with AKS, but a resume line may name it only
 * where its facts do (`resume-claims.ts`). An alias that starts
 * with `=` matches only in the case written, such as `=TS`, so that "ts" in
 * a word list does not count. A name matches as an alias does, unless an
 * entry says `nameMatch: 'exact'` or `'none'`. A word that is common in
 * English, such as "go" or "spring", either needs its case and a context
 * (see `goContext`) or is left out, and a longer alias stands in for it,
 * such as "Spring Boot".
 */

export const technologyKinds = [
  'language',
  'framework',
  'library',
  'database',
  'cloud',
  'platform',
  'tool',
] as const;
export type TechnologyKind = (typeof technologyKinds)[number];

export type CatalogEntry = {
  readonly key: string;
  readonly name: string;
  readonly kind: TechnologyKind;
  /** The other ways to write it. `=` first means the case must match too. */
  readonly aliases: ReadonlyArray<string>;
  /** Related products that count as it for a match, but are not its name, such as EKS for Kubernetes. */
  readonly related: ReadonlyArray<string>;
  /** How the name itself matches: in any case (the default), only in its case, or not at all. */
  readonly nameMatch?: 'exact' | 'none';
  /** A pattern that a match of an exact alias must stand in, for a word that is common in English. */
  readonly context?: RegExp;
};

type Options = { readonly name?: 'exact' | 'none'; readonly context?: RegExp };

function tech(
  key: string,
  name: string,
  kind: TechnologyKind,
  aliases = '',
  options: Options = {},
): CatalogEntry {
  const all = aliases === '' ? [] : aliases.split('|');
  return {
    key,
    name,
    kind,
    aliases: all.filter((alias) => !alias.startsWith('~')),
    related: all.filter((alias) => alias.startsWith('~')).map((alias) => alias.slice(1)),
    ...(options.name ? { nameMatch: options.name } : {}),
    ...(options.context ? { context: options.context } : {}),
  };
}

/** Every alias of an entry that matches it: its spellings, then its related products. */
export const matchAliasesOf = (entry: CatalogEntry): ReadonlyArray<string> => [
  ...entry.aliases,
  ...entry.related,
];

/**
 * Where "Go" names the language: after "in", "with" or "using", in a list
 * beside a comma or a slash, or before a word such as "service" or "code".
 * "Go to market" and "Go live" do not count.
 */
export const goContext =
  /(?<![\p{L}\p{N}_])(?:(?:in|with|using|and|or|of|on)\s+Go(?![\p{L}\p{N}_-])|Go(?=\s*[,/]|-based|\s+(?:and|or|services?|code|backend|microservices?|modules?|binar(?:y|ies)|programs?|developers?|engineers?|APIs?|servers?|stack|toolchain|SDK|librar(?:y|ies)|runtime|routines?|1\.\d+)(?![\p{L}\p{N}_])))/gu;

/** Matches exact-case "Effect" only in software-engineering context, never "side effect". */
const effectContext =
  /(?<![\p{L}\p{N}_])(?:(?:in|with|using)\s+Effect(?![\p{L}\p{N}_-])|Effect(?=\s+(?:APIs?|HTTP|RPC|SQL|UI|Schema|Layers?|Streams?|Fibers?|Services?|Runtime|Systems?|stack|workflows?|apps?|packages?|services?)(?![\p{L}\p{N}_])))/gu;

/** The AI coding tools that a short name of another one stands beside in a list. */
const aiTools = String.raw`(?:Claude Code|GitHub Copilot|Copilot|Cursor|Windsurf|Codex|Antigravity|Gemini CLI|Cline|Aider)`;

/** A list separator: a comma, a slash or an ampersand, and "or" or "and". */
const listSep = String.raw`(?:\s*[,/&]\s*(?:(?:or|and)\s+)?|\s+(?:or|and)\s+)`;

/**
 * Where a short name that is also a common word names an AI coding tool: in
 * its case, in a list beside another AI coding tool, as in "Claude Code or
 * Cursor", or before one of `after`, as in "Codex agents". So "a database
 * cursor", "Cursor-based pagination", "Codex Alimentarius" and "antigravity
 * research" do not count.
 */
function besideAiTools(word: string, after: string): RegExp {
  const end = String.raw`(?![\p{L}\p{N}_-])`;
  return new RegExp(
    [
      String.raw`(?<=${aiTools}${listSep})${word}${end}`,
      String.raw`(?<![\p{L}\p{N}_])${word}(?=${listSep}${aiTools}(?![\p{L}\p{N}_]))`,
      String.raw`(?<![\p{L}\p{N}_])${word}(?=\s+(?:${after})(?![\p{L}\p{N}_]))`,
    ].join('|'),
    'gu',
  );
}

const exact = { name: 'exact' } as const;

export const catalog: ReadonlyArray<CatalogEntry> = [
  // Languages.
  tech('javascript', 'JavaScript', 'language', 'JS|=ES6|ECMAScript|Vanilla JS'),
  tech('typescript', 'TypeScript', 'language', '=TS'),
  tech('python', 'Python', 'language', 'Python3|Python 3'),
  tech('java', 'Java', 'language'),
  tech('kotlin', 'Kotlin', 'language'),
  tech('scala', 'Scala', 'language', '', exact),
  tech('go', 'Go', 'language', 'Golang', { name: 'exact', context: goContext }),
  tech('rust', 'Rust', 'language', '', exact),
  tech('c', 'C', 'language', 'C language|C programming|ANSI C|C99|C11', { name: 'none' }),
  tech('cpp', 'C++', 'language', 'CPP|C plus plus'),
  tech('csharp', 'C#', 'language', 'C Sharp|CSharp'),
  tech('fsharp', 'F#', 'language', 'F Sharp|FSharp'),
  tech('swift', 'Swift', 'language', '', exact),
  tech('objective-c', 'Objective-C', 'language', 'ObjC|Objective C'),
  tech('ruby', 'Ruby', 'language', '', exact),
  tech('php', 'PHP', 'language'),
  tech('perl', 'Perl', 'language', '', exact),
  tech('elixir', 'Elixir', 'language', '', exact),
  tech('erlang', 'Erlang', 'language'),
  tech('haskell', 'Haskell', 'language', '', exact),
  tech('clojure', 'Clojure', 'language', '~ClojureScript'),
  tech('ocaml', 'OCaml', 'language'),
  tech('dart', 'Dart', 'language', '', exact),
  tech('lua', 'Lua', 'language', '', exact),
  tech('r', 'R', 'language', 'R language|R programming|~RStudio|~=R Shiny', { name: 'none' }),
  tech('julia', 'Julia', 'language', 'Julia language|JuliaLang', { name: 'none' }),
  tech('matlab', 'MATLAB', 'language'),
  tech('zig', 'Zig', 'language', '', exact),
  tech('solidity', 'Solidity', 'language', '', exact),
  tech('bash', 'Bash', 'language', 'Shell scripting|Shell scripts|~Zsh'),
  tech('powershell', 'PowerShell', 'language'),
  tech('sql', 'SQL', 'language', '~T-SQL|~PL/SQL'),
  tech('graphql', 'GraphQL', 'language'),
  tech('html', 'HTML', 'language', 'HTML5'),
  tech('css', 'CSS', 'language', 'CSS3'),
  tech('sass', 'Sass', 'language', 'SCSS'),
  tech('webassembly', 'WebAssembly', 'language', 'Wasm'),
  tech('cobol', 'COBOL', 'language'),
  tech('fortran', 'Fortran', 'language'),
  // Frontend frameworks and libraries.
  tech('react', 'React', 'framework', 'React.js|ReactJS|React JS'),
  tech('react-native', 'React Native', 'framework', 'ReactNative'),
  tech('nextjs', 'Next.js', 'framework', 'NextJS|Next JS'),
  tech('remix', 'Remix', 'framework', 'Remix Run', exact),
  tech('vue', 'Vue.js', 'framework', 'Vue|VueJS|Vue 3'),
  tech('nuxt', 'Nuxt', 'framework', 'Nuxt.js|NuxtJS'),
  tech('angular', 'Angular', 'framework', '', exact),
  tech('angularjs', 'AngularJS', 'framework', 'Angular.js'),
  tech('svelte', 'Svelte', 'framework'),
  tech('sveltekit', 'SvelteKit', 'framework'),
  tech('solidjs', 'SolidJS', 'framework', 'Solid.js'),
  tech('astro', 'Astro', 'framework', '', exact),
  tech('gatsby', 'Gatsby', 'framework', 'GatsbyJS', exact),
  tech('ember', 'Ember.js', 'framework', 'EmberJS'),
  tech('jquery', 'jQuery', 'library'),
  tech('redux', 'Redux', 'library', '~Redux Toolkit|~RTK Query'),
  tech('mobx', 'MobX', 'library'),
  tech('zustand', 'Zustand', 'library'),
  tech('react-query', 'TanStack Query', 'library', 'React Query'),
  tech('tailwind', 'Tailwind CSS', 'library', 'Tailwind|TailwindCSS'),
  tech('bootstrap', 'Bootstrap', 'library', '', exact),
  tech('material-ui', 'Material UI', 'library', '=MUI|Material-UI'),
  tech('threejs', 'Three.js', 'library', 'ThreeJS'),
  tech('d3', 'D3.js', 'library', '=D3|D3JS'),
  tech('webgl', 'WebGL', 'library'),
  tech('expo', 'Expo', 'framework', '', exact),
  tech('flutter', 'Flutter', 'framework', '', exact),
  tech('swiftui', 'SwiftUI', 'framework'),
  tech('electron', 'Electron', 'framework', 'Electron.js', exact),
  tech('tauri', 'Tauri', 'framework'),
  tech('ionic', 'Ionic', 'framework', '', exact),
  tech('xamarin', 'Xamarin', 'framework'),
  // Backend frameworks and runtimes.
  tech('nodejs', 'Node.js', 'platform', 'NodeJS|Node JS|=Node'),
  tech('deno', 'Deno', 'platform'),
  tech('bun', 'Bun', 'platform', '', exact),
  tech('express', 'Express', 'framework', 'Express.js|ExpressJS|=Express server|=Express API', {
    name: 'none',
  }),
  tech('nestjs', 'NestJS', 'framework', 'Nest.js'),
  tech('fastify', 'Fastify', 'framework'),
  tech('mastra', 'Mastra', 'framework', '', exact),
  tech('hono', 'Hono', 'framework'),
  tech('trpc', 'tRPC', 'library'),
  tech('django', 'Django', 'framework'),
  tech('flask', 'Flask', 'framework', '', exact),
  tech('fastapi', 'FastAPI', 'framework'),
  tech('celery', 'Celery', 'library', '', exact),
  tech('rails', 'Ruby on Rails', 'framework', 'RoR|=Rails'),
  tech('laravel', 'Laravel', 'framework'),
  tech('symfony', 'Symfony', 'framework'),
  tech('spring', 'Spring Boot', 'framework', '~Spring Framework|SpringBoot|~Spring MVC'),
  tech('hibernate', 'Hibernate', 'library', '', exact),
  tech('dotnet', '.NET', 'framework', 'dotnet|~.NET Core|~.NET Framework'),
  tech('aspnet', 'ASP.NET', 'framework', '~ASP.NET Core'),
  tech('phoenix', 'Phoenix', 'framework', 'Phoenix Framework|~Phoenix LiveView', { name: 'none' }),
  tech('wordpress', 'WordPress', 'platform'),
  tech('drupal', 'Drupal', 'platform'),
  tech('shopify', 'Shopify', 'platform'),
  tech('effect', 'Effect', 'library', 'Effect-TS|Effect TS', {
    name: 'exact',
    context: effectContext,
  }),
  tech('zod', 'Zod', 'library', '', exact),
  // Data, ORMs and messaging.
  tech('postgresql', 'PostgreSQL', 'database', 'Postgres|PSQL|=PG'),
  tech('mysql', 'MySQL', 'database'),
  tech('mariadb', 'MariaDB', 'database'),
  tech('sqlite', 'SQLite', 'database'),
  tech('sql-server', 'SQL Server', 'database', 'MSSQL|Microsoft SQL Server'),
  tech('oracle-db', 'Oracle Database', 'database', 'Oracle DB|=Oracle'),
  tech('mongodb', 'MongoDB', 'database', 'Mongo'),
  tech('redis', 'Redis', 'database'),
  tech('memcached', 'Memcached', 'database'),
  tech('cassandra', 'Cassandra', 'database', 'Apache Cassandra', exact),
  tech('dynamodb', 'DynamoDB', 'database', 'Dynamo DB'),
  tech('elasticsearch', 'Elasticsearch', 'database', 'Elastic Search|~OpenSearch'),
  tech('neo4j', 'Neo4j', 'database'),
  tech('clickhouse', 'ClickHouse', 'database'),
  tech('snowflake', 'Snowflake', 'database', '', exact),
  tech('bigquery', 'BigQuery', 'database', 'Big Query'),
  tech('redshift', 'Redshift', 'database', 'Amazon Redshift'),
  tech('supabase', 'Supabase', 'platform'),
  tech('firebase', 'Firebase', 'platform', '~Firestore'),
  tech('neon', 'Neon', 'database', 'Neon Postgres|Neon database', { name: 'none' }),
  tech('planetscale', 'PlanetScale', 'database'),
  tech('sqlalchemy', 'SQLAlchemy', 'library', '', exact),
  tech('prisma', 'Prisma', 'library'),
  tech('drizzle', 'Drizzle ORM', 'library', 'Drizzle-ORM|=Drizzle'),
  tech('sequelize', 'Sequelize', 'library'),
  tech('typeorm', 'TypeORM', 'library'),
  tech('kafka', 'Kafka', 'tool', 'Apache Kafka'),
  tech('rabbitmq', 'RabbitMQ', 'tool'),
  tech('spark', 'Apache Spark', 'tool', '~PySpark|=Spark'),
  tech('hadoop', 'Hadoop', 'tool'),
  tech('airflow', 'Airflow', 'tool', 'Apache Airflow', exact),
  tech('flink', 'Apache Flink', 'tool', '=Flink'),
  tech('databricks', 'Databricks', 'platform'),
  tech('dbt', 'dbt', 'tool', '', exact),
  tech('pandas', 'pandas', 'library'),
  tech('numpy', 'NumPy', 'library'),
  tech('scikit-learn', 'scikit-learn', 'library', 'sklearn|scikit learn'),
  tech('tensorflow', 'TensorFlow', 'library'),
  tech('pytorch', 'PyTorch', 'library'),
  tech('jupyter', 'Jupyter', 'tool', 'Jupyter Notebook|JupyterLab'),
  tech('tableau', 'Tableau', 'tool'),
  tech('power-bi', 'Power BI', 'tool', 'PowerBI'),
  tech('looker', 'Looker', 'tool', '', exact),
  // AI models, agents and retrieval.
  tech('langchain', 'LangChain', 'library'),
  tech('langgraph', 'LangGraph', 'library'),
  tech('llamaindex', 'LlamaIndex', 'library', 'Llama Index'),
  tech('crewai', 'CrewAI', 'library', 'Crew AI'),
  tech('vercel-ai-sdk', 'Vercel AI SDK', 'library'),
  tech('openai-api', 'OpenAI API', 'platform', '=OpenAI'),
  tech('claude-api', 'Claude API', 'platform', 'Anthropic API|=Anthropic'),
  tech('gemini-api', 'Gemini API', 'platform', 'Google Gemini'),
  tech('amazon-bedrock', 'Amazon Bedrock', 'cloud', 'AWS Bedrock|=Bedrock'),
  tech('hugging-face', 'Hugging Face', 'platform', 'HuggingFace'),
  tech('ollama', 'Ollama', 'tool'),
  tech('vllm', 'vLLM', 'tool'),
  tech('mcp', 'MCP', 'tool', 'Model Context Protocol', exact),
  // AI coding agents. "AI coding agents" is the practice; the others are the tools.
  tech(
    'ai-coding-agents',
    'AI coding agents',
    'tool',
    'AI coding agent|coding agents|coding agent|agentic coding|agentic software development|agent-driven development|AI-assisted coding|AI-assisted development|AI pair programming',
  ),
  tech('claude-code', 'Claude Code', 'tool'),
  tech('codex', 'Codex', 'tool', 'OpenAI Codex|Codex CLI|=Codex', {
    name: 'none',
    context: besideAiTools('Codex', 'agents?|CLI|cloud|app'),
  }),
  tech('gemini-cli', 'Gemini CLI', 'tool'),
  tech('antigravity', 'Google Antigravity', 'tool', '=Antigravity', {
    context: besideAiTools('Antigravity', 'agents?|IDE|CLI|editor'),
  }),
  tech('t3-code', 'T3 Code', 'tool'),
  tech('cursor', 'Cursor', 'tool', 'Cursor IDE|Cursor AI|Cursor editor|=Cursor', {
    name: 'none',
    context: besideAiTools('Cursor', 'IDE|AI|editor|agents?|rules'),
  }),
  tech('github-copilot', 'GitHub Copilot', 'tool'),
  tech('pgvector', 'pgvector', 'database'),
  tech('pinecone', 'Pinecone', 'database', '', exact),
  tech('weaviate', 'Weaviate', 'database'),
  tech('qdrant', 'Qdrant', 'database'),
  tech('chromadb', 'ChromaDB', 'database', 'Chroma DB'),
  tech('milvus', 'Milvus', 'database'),
  // Clouds and hosting.
  tech('aws', 'AWS', 'cloud', 'Amazon Web Services'),
  tech('aws-lambda', 'AWS Lambda', 'cloud', 'Lambda functions'),
  tech('aws-s3', 'Amazon S3', 'cloud', '=S3|AWS S3'),
  tech('aws-ec2', 'Amazon EC2', 'cloud', '=EC2|AWS EC2'),
  tech('aws-sqs', 'Amazon SQS', 'cloud', '=SQS|AWS SQS'),
  tech('cloudformation', 'CloudFormation', 'tool', 'AWS CloudFormation'),
  tech('gcp', 'Google Cloud', 'cloud', 'GCP|Google Cloud Platform'),
  tech('azure', 'Azure', 'cloud', 'Microsoft Azure', exact),
  tech('cloudflare', 'Cloudflare', 'cloud'),
  tech('cloudflare-workers', 'Cloudflare Workers', 'cloud', 'CF Workers'),
  tech('durable-objects', 'Durable Objects', 'cloud', 'Durable Object'),
  tech('workers-ai', 'Workers AI', 'cloud'),
  tech('vercel', 'Vercel', 'cloud'),
  tech('netlify', 'Netlify', 'cloud'),
  tech('heroku', 'Heroku', 'cloud'),
  tech('fly-io', 'Fly.io', 'cloud'),
  tech('digitalocean', 'DigitalOcean', 'cloud', 'Digital Ocean'),
  // Tools, infrastructure and services.
  tech('docker', 'Docker', 'tool', '~Docker Compose'),
  tech('kubernetes', 'Kubernetes', 'tool', 'K8s|~EKS|~GKE|~AKS'),
  tech('helm', 'Helm', 'tool', 'Helm charts', exact),
  tech('terraform', 'Terraform', 'tool'),
  tech('pulumi', 'Pulumi', 'tool'),
  tech('ansible', 'Ansible', 'tool'),
  tech('nginx', 'Nginx', 'tool'),
  tech('linux', 'Linux', 'platform', '~Ubuntu|~Debian'),
  tech('git', 'Git', 'tool'),
  tech('github', 'GitHub', 'tool'),
  tech('github-actions', 'GitHub Actions', 'tool'),
  tech('gitlab', 'GitLab', 'tool', 'GitLab CI'),
  tech('jenkins', 'Jenkins', 'tool', '', exact),
  tech('circleci', 'CircleCI', 'tool', 'Circle CI'),
  tech('nx', 'Nx', 'tool', 'Nx monorepo', exact),
  tech('turborepo', 'Turborepo', 'tool'),
  tech('webpack', 'Webpack', 'tool'),
  tech('vite', 'Vite', 'tool'),
  tech('esbuild', 'esbuild', 'tool'),
  tech('babel', 'Babel', 'tool', '', exact),
  tech('npm', 'npm', 'tool'),
  tech('pnpm', 'pnpm', 'tool'),
  tech('storybook', 'Storybook', 'tool'),
  tech('jest', 'Jest', 'tool', '', exact),
  tech('vitest', 'Vitest', 'tool'),
  tech('playwright', 'Playwright', 'tool', '', exact),
  tech('cypress', 'Cypress', 'tool', '', exact),
  tech('selenium', 'Selenium', 'tool'),
  tech('pytest', 'pytest', 'tool'),
  tech('junit', 'JUnit', 'tool'),
  tech('rspec', 'RSpec', 'tool'),
  tech('posthog', 'PostHog', 'platform', '', exact),
  tech('datadog', 'Datadog', 'tool'),
  tech('sentry', 'Sentry', 'tool', '', exact),
  tech('grafana', 'Grafana', 'tool'),
  tech('prometheus', 'Prometheus', 'tool', '', exact),
  tech('opentelemetry', 'OpenTelemetry', 'tool', 'OTel'),
  tech('splunk', 'Splunk', 'tool'),
  tech('stripe', 'Stripe', 'platform', '', exact),
  tech('twilio', 'Twilio', 'platform'),
  tech('clerk', 'Clerk', 'platform', '', exact),
  tech('auth0', 'Auth0', 'platform'),
  tech('okta', 'Okta', 'platform'),
  tech('oauth', 'OAuth', 'tool', 'OAuth2|OAuth 2.0|~OpenID Connect|~OIDC'),
  tech('grpc', 'gRPC', 'tool'),
  tech('rest', 'REST', 'tool', 'RESTful|REST API|REST APIs', exact),
  tech('websockets', 'WebSockets', 'tool', 'WebSocket'),
  tech('protobuf', 'Protocol Buffers', 'tool', 'Protobuf'),
  tech('openapi', 'OpenAPI', 'tool', 'Swagger'),
  tech('figma', 'Figma', 'tool'),
  tech('jira', 'Jira', 'tool'),
  tech('ios', 'iOS', 'platform', '', exact),
  tech('android', 'Android', 'platform'),
  tech('unity', 'Unity', 'platform', 'Unity3D|Unity 3D', exact),
  tech('unreal', 'Unreal Engine', 'platform', '~UE5|~UE4'),
  tech('salesforce', 'Salesforce', 'platform'),
  tech('ethereum', 'Ethereum', 'platform'),
];
