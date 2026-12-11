import { roleWebsiteOf } from '@repo/bank/contract/checks';
import { readImport } from '@repo/bank/contract/import';
import type { ImportBlock } from '@repo/bank/contract/import';
import { nameForm } from '@repo/bank/contract/import-duplicates';
import { bankLimits } from '@repo/bank/contract/limits';
import { findTechnologies, technologyOf } from '@repo/bank/contract/technologies';
import { isGithubSecretPath } from '@repo/bank/service/github-secret-path';
import type { GithubEvidence } from '@repo/bank/service/github-source';

/** One project planned in pass 1 before per-project extraction. */
export type PlannedProject = {
  readonly name: string;
  readonly focus: string;
  readonly paths: ReadonlyArray<string>;
};

/** One extracted fact before deterministic hygiene filtering. */
type ExtractedFact = {
  readonly text: string;
  readonly tier: 'bank' | 'bank+question';
  readonly question: string;
};

/** One extracted project before deterministic hygiene filtering. */
export type ExtractedProject = {
  readonly name: string;
  readonly context: string;
  readonly action: string;
  readonly result: string;
  readonly learning: string;
  readonly teamSize: string;
  readonly partners: string;
  readonly reach: string;
  readonly technologies: ReadonlyArray<string>;
  readonly facts: ReadonlyArray<ExtractedFact>;
};

const defaultConfirmationQuestion =
  'Confirm this detail and any measured production impact before adding it to your bank.';

const commitCountPattern =
  /\b(?:authored|made|wrote|submitted|landed|merged|has|with)?\s*\d+\s+(?:of\s+\d+\s+)?(?:commits?|pull requests?|prs?)\b/iu;
const hexShaPattern = /\b(?=[0-9a-f]*[a-f])(?=[0-9a-f]*\d)[0-9a-f]{7,40}\b/u;
const hexShaGlobalPattern = /\b(?=[0-9a-f]*[a-f])(?=[0-9a-f]*\d)[0-9a-f]{7,40}\b/gu;
const secretMentionPattern =
  /(?:^|[\s/`"'(-])(?:\.env(?:\.[a-z0-9_-]+)?|[a-z0-9._-]+\.env|[a-z0-9._-]*(?:credentials?|secrets?(?!ariat))[a-z0-9._-]*\.json|id_(?:rsa|ed25519)|\.npmrc|\.pypirc)(?=$|[\s/`"'),.;:])/iu;
const ticketBracketPattern = /\s*\[[A-Z][A-Z0-9]{1,9}-\d+\]\s*/gu;
const ticketInlinePattern = /\b[A-Z][A-Z0-9]{1,9}-\d+\b/gu;
const prRefPattern =
  /(?:\s*\((?:PR\s*)?#\d+\)|(?<=^|\s)(?:PR|pull request|issue)\s+#?\d+\b|(?<=^|\s)#\d+\b)/giu;

const wordCount = (text: string) =>
  text
    .trim()
    .split(/\s+/u)
    .filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

/** Clamps a string to `max` characters cleanly on a word boundary without stripping repo slugs. */
export function clampText(raw: string, max: number): string {
  const normalized = raw.replaceAll(/\s+/gu, ' ').trim();
  if (normalized.length <= max) {
    return normalized;
  }
  const sliced = normalized.slice(0, max - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? sliced.slice(0, lastSpace) : sliced).trimEnd()}…`;
}

/** True when stripping a PR/issue/ticket/SHA left only a 0–1 word stub like "Fixed" or "Merged". */
function isReferenceStub(raw: string, cleaned: string): boolean {
  if (cleaned === '') {
    return true;
  }
  const hadRef = cleaned !== clampText(raw, Math.max(raw.length, 1));
  return hadRef && wordCount(cleaned) <= 1;
}

/** Cleans model text: strips ticket keys, PR/issue numbers, short/full SHAs and excess spaces. */
export function cleanMinedText(raw: string, max: number): string {
  const cleaned = raw
    .replaceAll(ticketBracketPattern, ' ')
    .replaceAll(prRefPattern, '')
    .replaceAll(ticketInlinePattern, '')
    .replaceAll(hexShaGlobalPattern, '')
    .replaceAll(/\s+/gu, ' ')
    .replaceAll(/\s+([,.;:])/gu, '$1')
    .trim();
  return wordCount(cleaned) === 0 ? '' : clampText(cleaned, max);
}

/** True when generated text leaks commit counts, commit SHAs, or secret file paths. */
export function hasDisallowedNoise(text: string): boolean {
  if (
    commitCountPattern.test(text) ||
    hexShaPattern.test(text) ||
    secretMentionPattern.test(text)
  ) {
    return true;
  }
  for (const token of text.split(/\s+/u)) {
    const bare = token.replaceAll(/^['"`([<]+|['"`)\]>.,;:]+$/gu, '');
    if (bare.includes('/') && isGithubSecretPath(bare)) {
      return true;
    }
  }
  return false;
}

/** Sanitizes a non-fact generated text field, dropping it when disallowed noise remains. */
function cleanField(raw: string, max: number): string {
  if (hasDisallowedNoise(raw)) {
    return '';
  }
  const cleaned = cleanMinedText(raw, max);
  return hasDisallowedNoise(cleaned) ? '' : cleaned;
}

/** Formats a compact ~4–8 KB evidence digest reused as the cached prompt context across passes. */
export function formatGithubDigest(evidence: GithubEvidence): string {
  const { metadata } = evidence;
  const lines: Array<string> = [
    `Repository: ${metadata.fullName} (${metadata.private ? 'private' : 'public'})`,
    `Default branch: ${metadata.defaultBranch}`,
    `Created: ${metadata.createdAt.slice(0, 10)} | Last pushed: ${metadata.pushedAt.slice(0, 10)}`,
    metadata.description ? `Description: ${metadata.description}` : '',
    metadata.homepage ? `Homepage: ${metadata.homepage}` : '',
    metadata.topics.length > 0 ? `Topics: ${metadata.topics.join(', ')}` : '',
    `Total readable files: ${evidence.totalFiles}${evidence.treeTruncated ? ' (partial tree; GitHub truncated recursive listing)' : ''}`,
    `Languages: ${evidence.languages.map((item) => `${item.language} (${item.count})`).join(', ') || metadata.language || 'Unknown'}`,
    `Top directories: ${evidence.topDirectories.map((item) => `${item.dir} (${item.count})`).join(', ')}`,
    `Verified manifest technologies: ${evidence.detectedTechnologies.join(', ') || 'None detected'}`,
    `Sampled commits: ${evidence.commits.length} (author commits: ${evidence.authorCommits}, distinct authors in sample: ${evidence.distinctAuthors}${evidence.authorFilter ? `, filtered by "${evidence.authorFilter}"` : ''})`,
  ].filter(Boolean);

  if (evidence.distinctAuthors > 1) {
    lines.push(
      'Ownership rule: Multiple authors appear in the commit sample. Do NOT claim solo ownership unless explicitly evidenced; scope contributions accurately.',
    );
  }

  const seenSubjects = new Set<string>();
  const commitLines: Array<string> = [];
  for (const commit of evidence.commits) {
    const subject = cleanMinedText(commit.subject, 140);
    if (subject === '' || /^merge\b/iu.test(subject)) {
      continue;
    }
    const key = subject.toLowerCase();
    if (seenSubjects.has(key)) {
      continue;
    }
    seenSubjects.add(key);
    commitLines.push(`- [${commit.date}] ${subject}`);
    if (commitLines.length >= 35) {
      break;
    }
  }
  if (commitLines.length > 0) {
    lines.push('', 'Recent commit themes:', ...commitLines);
  }

  for (const file of evidence.files) {
    if (isGithubSecretPath(file.path)) {
      continue;
    }
    lines.push('', `--- FILE: ${file.path} ---`, file.content.slice(0, 1800));
  }
  return lines.join('\n');
}

const escapeRegex = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);

/** Checks whether a non-catalog technology name appears as a whole word in repository evidence. */
function appearsAsWholeWord(term: string, texts: ReadonlyArray<string>): boolean {
  if (term.length < 3 || /^readme$/iu.test(term)) {
    return false;
  }
  const pattern = new RegExp(
    String.raw`(?<![\p{L}\p{N}_]|[\p{L}\p{N}]\.)${escapeRegex(term)}(?![\p{L}\p{N}_]|\.[\p{L}\p{N}])`,
    'iu',
  );
  return texts.some((text) => pattern.test(text));
}

/** Keeps only canonical technologies verified in manifests or word-boundary matched in evidence. */
export function filterVerifiedTechnologies(
  claimed: ReadonlyArray<string>,
  verified: ReadonlyArray<string>,
  evidenceTexts: ReadonlyArray<string>,
): ReadonlyArray<string> {
  const confirmedByKey = new Map<string, string>();
  for (const name of verified) {
    const tech = technologyOf(name);
    if (tech) {
      confirmedByKey.set(tech.key, tech.name);
    }
  }
  for (const match of findTechnologies(evidenceTexts)) {
    if (!confirmedByKey.has(match.key)) {
      confirmedByKey.set(match.key, match.name);
    }
  }
  const out: Array<string> = [];
  const seen = new Set<string>();
  for (const raw of claimed) {
    const tech = technologyOf(raw);
    if (!tech || seen.has(tech.key)) {
      continue;
    }
    const confirmed = confirmedByKey.get(tech.key);
    if (confirmed) {
      seen.add(tech.key);
      out.push(confirmed);
    } else if (tech.kind === null && appearsAsWholeWord(tech.name, evidenceTexts)) {
      seen.add(tech.key);
      out.push(tech.name);
    }
    if (out.length >= 12) {
      break;
    }
  }
  if (out.length === 0) {
    return verified.slice(0, 8);
  }
  return out;
}

function monthOf(iso: string): string {
  const match = /^(\d{4}-\d{2})/u.exec(iso);
  return match ? (match[1] ?? '') : '';
}

function isRecent(iso: string, nowMs: number): boolean {
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) && nowMs - parsed < 90 * 24 * 60 * 60 * 1000;
}

/** Collects the first nested validation problem from a parsed block, if any item is unusable. */
function nestedBlockProblem(block: ImportBlock): string | undefined {
  if (block.projects.length === 0) {
    return 'No usable projects remained after validation.';
  }
  const problems = [
    ...(block.role?.problems ?? []),
    ...block.projects.flatMap((project) => [
      ...project.problems,
      ...project.technologies.flatMap((tech) => tech.problems),
      ...project.facts.flatMap((fact) => fact.problems),
    ]),
  ];
  return problems[0];
}

/** Assembles and validates a `version: 1` `bank-import` block from mined projects. */
export function assembleBankImportBlock(input: {
  readonly evidence: GithubEvidence;
  readonly roleKind: 'job' | 'side';
  readonly roleTitle: string;
  readonly projects: ReadonlyArray<ExtractedProject>;
  readonly nowMs: number;
}):
  | {
      readonly ok: true;
      readonly text: string;
      readonly projectsFound: number;
      readonly factsFound: number;
    }
  | { readonly ok: false; readonly problem: string } {
  const { evidence, roleKind, roleTitle, nowMs } = input;
  const evidenceTexts = [
    evidence.metadata.description,
    ...evidence.metadata.topics,
    ...evidence.commits.map((commit) => commit.subject),
    ...evidence.files.map((file) => file.content),
  ].filter((entry) => entry.trim() !== '');

  const commitDates = evidence.commits
    .map((commit) => commit.date)
    .filter((date) => /^\d{4}-\d{2}/u.test(date))
    .toSorted();
  const start = monthOf(evidence.metadata.createdAt) || monthOf(commitDates[0] ?? '');
  const latestIso = evidence.metadata.pushedAt || commitDates.at(-1) || '';
  const endCandidate = isRecent(latestIso, nowMs) ? '' : monthOf(latestIso);
  const end = endCandidate !== '' && start !== '' && endCandidate < start ? start : endCandidate;

  const candidateUrl =
    evidence.metadata.homepage.trim() ||
    (evidence.metadata.private ? '' : `https://github.com/${evidence.metadata.fullName}`);
  const parsedWebsite =
    candidateUrl.length <= bankLimits.website ? roleWebsiteOf(candidateUrl, roleKind) : undefined;
  const website = parsedWebsite && parsedWebsite.length <= bankLimits.website ? parsedWebsite : '';

  const employer = clampText(
    roleKind === 'side' ? evidence.repo.repo : evidence.repo.owner,
    bankLimits.employer,
  );
  const cleanedTitle = cleanField(roleTitle, bankLimits.title);
  const title = cleanedTitle || (roleKind === 'side' ? 'Creator' : 'Software Engineer');

  const seenProjectNames = new Set<string>();
  const projects = input.projects
    .map((project) => {
      const cleanedName = cleanField(project.name, bankLimits.name);
      const name = cleanedName || clampText(project.name, bankLimits.name);
      const normalizedName = nameForm(name);
      if (name === '' || normalizedName === '' || seenProjectNames.has(normalizedName)) {
        return null;
      }
      seenProjectNames.add(normalizedName);
      const seenFacts = new Set<string>();
      const facts: Array<ExtractedFact & { readonly private: boolean }> = [];
      for (const fact of project.facts) {
        if (hasDisallowedNoise(fact.text)) {
          continue;
        }
        const text = cleanMinedText(fact.text, bankLimits.fact);
        if (isReferenceStub(fact.text, text) || hasDisallowedNoise(text)) {
          continue;
        }
        const key = text.toLowerCase();
        if (seenFacts.has(key)) {
          continue;
        }
        seenFacts.add(key);
        const tier: 'bank' | 'bank+question' =
          fact.tier === 'bank+question' ? 'bank+question' : 'bank';
        const cleanedQuestion = cleanField(fact.question, 300);
        const validQuestion = isReferenceStub(fact.question, cleanedQuestion)
          ? ''
          : cleanedQuestion;
        const question =
          tier === 'bank+question' ? validQuestion || defaultConfirmationQuestion : '';
        facts.push({
          text,
          private: evidence.metadata.private,
          tier,
          question,
        });
        if (facts.length >= 6) {
          break;
        }
      }
      const context = cleanField(project.context, bankLimits.part);
      const action = cleanField(project.action, bankLimits.part);
      const result = cleanField(project.result, bankLimits.part);
      const learning = cleanField(project.learning, bankLimits.part);
      if (facts.length === 0 && context === '' && action === '' && result === '') {
        return null;
      }
      return {
        name,
        context,
        action,
        result,
        learning,
        teamSize: cleanField(project.teamSize, bankLimits.scope),
        partners: cleanField(project.partners, bankLimits.scope),
        reach: cleanField(project.reach, bankLimits.scope),
        private: evidence.metadata.private,
        technologies: filterVerifiedTechnologies(
          project.technologies,
          evidence.detectedTechnologies,
          evidenceTexts,
        ),
        facts,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .slice(0, 4);

  const payload = {
    version: 1,
    source: `github:${evidence.metadata.fullName}`,
    role: {
      kind: roleKind,
      employer,
      legalName: '',
      website,
      title,
      standardTitle: '',
      location: '',
      start,
      end,
      private: evidence.metadata.private,
    },
    projects,
  };
  const text = JSON.stringify(payload, null, 2);
  const verified = readImport(text);
  if (!verified.ok) {
    return { ok: false, problem: verified.problem };
  }
  const nestedProblem = nestedBlockProblem(verified.block);
  if (nestedProblem) {
    return { ok: false, problem: nestedProblem };
  }
  const factsFound = projects.reduce((sum, project) => sum + project.facts.length, 0);
  return { ok: true, text, projectsFound: projects.length, factsFound };
}
