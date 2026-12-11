import { roleWebsiteOf } from '@repo/bank/contract/checks';
import { readImport } from '@repo/bank/contract/import';
import { bankLimits } from '@repo/bank/contract/limits';
import { technologyOf } from '@repo/bank/contract/technologies';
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

const commitCountPattern =
  /\b(?:authored|made|wrote|submitted|landed|merged|has|with)?\s*\d+\s+(?:of\s+\d+\s+)?(?:commits?|pull requests?|prs?)\b/iu;
const rawShaPattern = /\b[0-9a-f]{12,40}\b/u;
const secretMentionPattern =
  /(?:^|[\s/`"'(-])(?:\.env(?:\.[a-z0-9_-]+)?|[a-z0-9._-]*secret[a-z0-9._-]*\.json|credentials?\.json|id_(?:rsa|ed25519)|\.npmrc|\.pypirc)(?=$|[\s/`"'),.;:])/iu;
const ticketBracketPattern = /\s*\[[A-Z][A-Z0-9]{1,9}-\d+\]\s*/gu;
const ticketInlinePattern = /\b[A-Z][A-Z0-9]{1,9}-\d+\b/gu;
const prRefPattern = /(?:\s*\((?:PR\s*)?#\d+\)|\s*\b(?:PR|pull request|issue)\s*#\d+\b)/giu;

/** Cleans model text: strips ticket keys, PR numbers, and excess whitespace, clamped to `max`. */
export function cleanMinedText(raw: string, max: number): string {
  const cleaned = raw
    .replaceAll(ticketBracketPattern, ' ')
    .replaceAll(prRefPattern, '')
    .replaceAll(ticketInlinePattern, '')
    .replaceAll(/\s+/gu, ' ')
    .replaceAll(/\s+([,.;:])/gu, '$1')
    .trim();
  if (cleaned.length <= max) {
    return cleaned;
  }
  const sliced = cleaned.slice(0, max - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? sliced.slice(0, lastSpace) : sliced).trimEnd()}…`;
}

/** True when a mined fact leaks commit counts, SHAs, or secret file paths and should be dropped. */
export function hasDisallowedNoise(text: string): boolean {
  if (
    commitCountPattern.test(text) ||
    rawShaPattern.test(text) ||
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
    `Total readable files: ${evidence.totalFiles}`,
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

/** Keeps only canonical technologies verified in manifests or explicitly present in the digest. */
export function filterVerifiedTechnologies(
  claimed: ReadonlyArray<string>,
  verified: ReadonlyArray<string>,
  digestLower: string,
): ReadonlyArray<string> {
  const verifiedKeys = new Map<string, string>();
  for (const name of verified) {
    const tech = technologyOf(name);
    if (tech) {
      verifiedKeys.set(tech.key, tech.name);
    }
  }
  const out: Array<string> = [];
  const seen = new Set<string>();
  for (const raw of claimed) {
    const tech = technologyOf(raw);
    if (!tech || seen.has(tech.key)) {
      continue;
    }
    const confirmed = verifiedKeys.get(tech.key);
    if (confirmed) {
      seen.add(tech.key);
      out.push(confirmed);
      continue;
    }
    if (tech.name.length >= 3 && digestLower.includes(tech.name.toLowerCase())) {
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

/** Assembles and validates a `version: 1` `bank-import` block from mined projects. */
export function assembleBankImportBlock(input: {
  readonly evidence: GithubEvidence;
  readonly roleKind: 'job' | 'side';
  readonly roleTitle: string;
  readonly projects: ReadonlyArray<ExtractedProject>;
  readonly digest: string;
  readonly nowMs: number;
}):
  | {
      readonly ok: true;
      readonly text: string;
      readonly projectsFound: number;
      readonly factsFound: number;
    }
  | { readonly ok: false; readonly problem: string } {
  const { evidence, roleKind, roleTitle, digest, nowMs } = input;
  const digestLower = digest.toLowerCase();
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
  const website = roleWebsiteOf(candidateUrl, roleKind) ?? '';
  const employer = cleanMinedText(
    roleKind === 'side' ? evidence.repo.repo : evidence.repo.owner,
    bankLimits.employer,
  );
  const title = cleanMinedText(
    roleTitle || (roleKind === 'side' ? 'Creator' : 'Software Engineer'),
    bankLimits.title,
  );

  const projects = input.projects
    .map((project) => {
      const name = cleanMinedText(project.name, bankLimits.name);
      if (name === '') {
        return null;
      }
      const seenFacts = new Set<string>();
      const facts: Array<ExtractedFact & { readonly private: boolean }> = [];
      for (const fact of project.facts) {
        const text = cleanMinedText(fact.text, bankLimits.fact);
        if (text === '' || hasDisallowedNoise(text)) {
          continue;
        }
        const key = text.toLowerCase();
        if (seenFacts.has(key)) {
          continue;
        }
        seenFacts.add(key);
        const question = cleanMinedText(fact.question, 300);
        const tier: 'bank' | 'bank+question' =
          fact.tier === 'bank+question' && question !== '' ? 'bank+question' : 'bank';
        facts.push({
          text,
          private: evidence.metadata.private,
          tier,
          question: tier === 'bank+question' ? question : '',
        });
        if (facts.length >= 6) {
          break;
        }
      }
      return {
        name,
        context: cleanMinedText(project.context, bankLimits.part),
        action: cleanMinedText(project.action, bankLimits.part),
        result: cleanMinedText(project.result, bankLimits.part),
        learning: cleanMinedText(project.learning, bankLimits.part),
        teamSize: cleanMinedText(project.teamSize, bankLimits.scope),
        partners: cleanMinedText(project.partners, bankLimits.scope),
        reach: cleanMinedText(project.reach, bankLimits.scope),
        private: evidence.metadata.private,
        technologies: filterVerifiedTechnologies(
          project.technologies,
          evidence.detectedTechnologies,
          digestLower,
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
  const factsFound = projects.reduce((sum, project) => sum + project.facts.length, 0);
  return { ok: true, text, projectsFound: projects.length, factsFound };
}
