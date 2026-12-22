/**
 * Shared classifier for software and AI/ML/infrastructure engineering roles.
 * Used on both the server (board summary indexing) and client (Companies table
 * SWE counts, freshness, and nested table filtering).
 */

import * as SoftwareRolePatterns from '@repo/jobs/contract/software-role-patterns';

function isCompactSep(ch: string | undefined): boolean {
  return ch === '-' || ch === '/';
}

function trimEdgeSeparators(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && (text[start] === ' ' || isCompactSep(text[start]))) {
    start += 1;
  }
  while (end > start && (text[end - 1] === ' ' || isCompactSep(text[end - 1]))) {
    end -= 1;
  }
  return text.slice(start, end);
}

function collapseCompactSeparators(text: string): string {
  let result = '';
  let i = 0;
  while (i < text.length) {
    if (!isCompactSep(text[i])) {
      result += text.charAt(i);
      i += 1;
      continue;
    }
    let j = i + 1;
    while (
      j < text.length &&
      (isCompactSep(text[j]) ||
        (text[j] === ' ' && j + 1 < text.length && isCompactSep(text[j + 1])))
    ) {
      j += text[j] === ' ' ? 2 : 1;
    }
    result += j > i + 1 ? '-' : text.charAt(i);
    i = j;
  }
  return result;
}

function stripCohortFromSegment(segment: string): string {
  return trimEdgeSeparators(
    collapseCompactSeparators(
      segment.replaceAll(SoftwareRolePatterns.seasonOrYearToken, '').replaceAll(/\s+/gu, ' '),
    ),
  );
}

function stripOuterMetadataWords(text: string): string {
  let current = text.trim();
  let match = SoftwareRolePatterns.leadingMetadataWord.exec(current);
  while (match) {
    current = current.slice(match[0].length).trim();
    match = SoftwareRolePatterns.leadingMetadataWord.exec(current);
  }
  match = SoftwareRolePatterns.trailingMetadataWord.exec(current);
  while (match) {
    current = current.slice(0, match.index).trim();
    match = SoftwareRolePatterns.trailingMetadataWord.exec(current);
  }
  return current;
}

function isMetadataWords(text: string): boolean {
  const stripped = stripOuterMetadataWords(text);
  return !stripped || SoftwareRolePatterns.ignorableMetadataSegment.test(stripped);
}

function findCompactSplit(
  text: string,
  predicate: (left: string, rest: string) => boolean,
): { left: string; rest: string } | undefined {
  for (let i = 1; i < text.length - 1; i += 1) {
    if (
      !isCompactSep(text[i]) ||
      (/[0-9]/u.test(text.charAt(i - 1)) && /[0-9]/u.test(text.charAt(i + 1)))
    ) {
      continue;
    }
    const left = text.slice(0, i).trim();
    const rest = trimEdgeSeparators(text.slice(i + 1));
    if (predicate(left, rest)) {
      return { left, rest };
    }
  }
  return undefined;
}

function stripLeadingCompactMetadata(segment: string): string {
  let current = trimEdgeSeparators(segment);
  let split = findCompactSplit(current, isMetadataWords);
  while (split) {
    current = split.rest;
    split = findCompactSplit(current, isMetadataWords);
  }
  return current;
}

function cleanSegmentEdges(segment: string): string {
  return stripOuterMetadataWords(stripLeadingCompactMetadata(segment));
}

function isIgnorableMetadataSegment(segment: string): boolean {
  return isMetadataWords(stripLeadingCompactMetadata(segment));
}

function hasNonSoftwarePrimaryRole(primaryRole: string): boolean {
  return (
    SoftwareRolePatterns.nonSoftwareDisciplineRole.test(primaryRole) ||
    SoftwareRolePatterns.nonSoftwareEngineeringRole.test(primaryRole) ||
    SoftwareRolePatterns.nonSoftwareOccupation.test(primaryRole)
  );
}

function splitNonPrefixCompact(segment: string): string {
  const split = findCompactSplit(segment, (left) => {
    const cleaned = stripOuterMetadataWords(left);
    return Boolean(
      cleaned &&
      (SoftwareRolePatterns.roleEndingHint.test(cleaned) || hasNonSoftwarePrimaryRole(cleaned)),
    );
  });
  return split ? stripOuterMetadataWords(split.left) : segment;
}

function splitParentheticals(text: string): {
  outside: string;
  parens: string[];
  beforeFirstParen: string;
} {
  let outside = '';
  let currentParen = '';
  let beforeFirstParen = '';
  let sawParen = false;
  const parens: string[] = [];
  let depth = 0;
  for (const ch of text) {
    if (ch === '(') {
      if (depth === 0 && !sawParen) {
        beforeFirstParen = outside.trim();
        sawParen = true;
      }
      depth += 1;
    } else if (ch === ')' && depth > 0) {
      depth -= 1;
      if (depth === 0) {
        const trimmed = currentParen.trim();
        if (trimmed) {
          parens.push(trimmed);
        }
        currentParen = '';
      }
    } else if (depth === 0) {
      outside += ch;
    } else {
      currentParen += ch;
    }
  }
  return { outside: outside.trim().replaceAll(/\s+/gu, ' '), parens, beforeFirstParen };
}

function hasRoleToken(pattern: RegExp, text: string): boolean {
  return pattern.test(text.replaceAll(SoftwareRolePatterns.developerTeamNoun, ''));
}

function splitLeadingPrefixCompact(segment: string): { prefix: string; rest: string } | undefined {
  const split = findCompactSplit(stripLeadingCompactMetadata(segment), (left, rest) =>
    Boolean(rest && SoftwareRolePatterns.standalonePrefix.test(stripOuterMetadataWords(left))),
  );
  return split ? { prefix: stripOuterMetadataWords(split.left), rest: split.rest } : undefined;
}

function extractStandalonePrefix(segment: string): string | undefined {
  let current = cleanSegmentEdges(segment);
  if (!current || SoftwareRolePatterns.standalonePrefix.test(current)) {
    return current || undefined;
  }
  let split = splitLeadingPrefixCompact(current);
  while (split) {
    const effectivePrefix = split.prefix;
    current = cleanSegmentEdges(split.rest);
    if (!current || isIgnorableMetadataSegment(current)) {
      return effectivePrefix;
    }
    if (SoftwareRolePatterns.standalonePrefix.test(current)) {
      return current;
    }
    split = splitLeadingPrefixCompact(current);
  }
  return undefined;
}

function combinePrefixWithRight(prefix: string, right: string): string {
  let effectivePrefix = prefix;
  let current = cleanSegmentEdges(right);
  let nextSplit = current ? splitLeadingPrefixCompact(current) : undefined;
  while (nextSplit) {
    effectivePrefix = nextSplit.prefix;
    current = cleanSegmentEdges(nextSplit.rest);
    nextSplit = current ? splitLeadingPrefixCompact(current) : undefined;
  }
  if (!current || isIgnorableMetadataSegment(current)) {
    return effectivePrefix;
  }
  const compact = splitNonPrefixCompact(current);
  return compact ? `${effectivePrefix} ${compact}` : effectivePrefix;
}

function matchCompactPrefix(segment: string): string | undefined {
  const split = splitLeadingPrefixCompact(segment);
  return split ? combinePrefixWithRight(split.prefix, split.rest) : undefined;
}

function specialtyKindOf(text: string): 'explicit' | 'domain' | undefined {
  if (SoftwareRolePatterns.explicitSoftwareSpecialty.test(text)) {
    return 'explicit';
  }
  return SoftwareRolePatterns.domainSensitiveSpecialty.test(text) ? 'domain' : undefined;
}

function matchSpecialtyRole(candidate: string): 'explicit' | 'domain' | undefined {
  let rest = stripOuterMetadataWords(candidate);
  let match = SoftwareRolePatterns.leadingStandalonePrefix.exec(rest);
  while (match) {
    rest = stripOuterMetadataWords(rest.slice(match[0].length));
    const kind = specialtyKindOf(rest);
    if (kind) {
      return kind;
    }
    match = SoftwareRolePatterns.leadingStandalonePrefix.exec(rest);
  }
  const suffixMatch = SoftwareRolePatterns.trailingRoleSuffix.exec(rest);
  return suffixMatch
    ? specialtyKindOf(stripOuterMetadataWords(rest.slice(0, suffixMatch.index)))
    : undefined;
}

function extractRoleMatch(
  text: string,
  splitParens: boolean,
): { role: string; kind: 'none' | 'prefix' | 'role' } {
  const segments = text
    .split(splitParens ? /[,|–—()]| - | \/ /u : /[,|–—]| - | \/ /u)
    .map(stripCohortFromSegment)
    .filter(Boolean);
  const index = segments.findIndex(
    (part) =>
      hasRoleToken(SoftwareRolePatterns.roleSegmentHint, part) ||
      hasNonSoftwarePrimaryRole(part) ||
      Boolean(extractStandalonePrefix(part)) ||
      Boolean(matchCompactPrefix(part)),
  );
  const segment = index === -1 ? undefined : segments[index];
  if (!segment) {
    return { role: segments[0] ?? '', kind: 'none' };
  }
  const segmentPrefix = extractStandalonePrefix(segment);
  if (segmentPrefix) {
    let effectivePrefix = segmentPrefix;
    for (let j = index + 1; j < segments.length; j += 1) {
      const nextSegment = segments[j] ?? '';
      if (isIgnorableMetadataSegment(nextSegment)) {
        continue;
      }
      const nextPrefix = extractStandalonePrefix(nextSegment);
      if (nextPrefix) {
        effectivePrefix = nextPrefix;
        continue;
      }
      return {
        role: combinePrefixWithRight(effectivePrefix, nextSegment),
        kind: 'prefix',
      };
    }
    return { role: effectivePrefix, kind: 'prefix' };
  }
  const compactRole = matchCompactPrefix(segment);
  if (compactRole) {
    return { role: compactRole, kind: 'prefix' };
  }
  return { role: splitNonPrefixCompact(stripLeadingCompactMetadata(segment)), kind: 'role' };
}

function isRecognizedRole(candidate: string): boolean {
  return (
    hasNonSoftwarePrimaryRole(candidate) ||
    SoftwareRolePatterns.explicitSoftwareTitle.test(candidate) ||
    SoftwareRolePatterns.domainSensitiveEngineeringTitle.test(candidate) ||
    Boolean(matchSpecialtyRole(candidate)) ||
    hasRoleToken(SoftwareRolePatterns.genericEngineer, candidate)
  );
}

function hasNonSoftwareQualifier(cleanTitle: string): boolean {
  return (
    SoftwareRolePatterns.nonSoftwareDiscipline.test(cleanTitle) ||
    SoftwareRolePatterns.nonSoftwareEngineeringRole.test(cleanTitle) ||
    SoftwareRolePatterns.nonSoftwareOccupation.test(cleanTitle)
  );
}

function primaryRoleOf(cleanTitle: string): string {
  const { outside, parens, beforeFirstParen } = splitParentheticals(cleanTitle);
  if (!outside || !stripCohortFromSegment(outside)) {
    return extractRoleMatch(cleanTitle, true).role;
  }
  const match = extractRoleMatch(outside, false);
  const leadingPrefix = beforeFirstParen
    ? extractStandalonePrefix(stripCohortFromSegment(beforeFirstParen))
    : undefined;
  if (leadingPrefix && parens.length > 0) {
    for (const rawParen of parens) {
      const paren = stripCohortFromSegment(rawParen);
      if (!paren || isIgnorableMetadataSegment(paren)) {
        continue;
      }
      const candidate = combinePrefixWithRight(leadingPrefix, paren);
      if (
        hasNonSoftwarePrimaryRole(candidate) ||
        (match.kind === 'prefix' && hasNonSoftwareQualifier(candidate)) ||
        (hasRoleToken(SoftwareRolePatterns.roleSegmentHint, paren) && !isRecognizedRole(candidate))
      ) {
        return candidate;
      }
    }
  }
  if (match.kind !== 'prefix' || isRecognizedRole(match.role)) {
    return match.role;
  }
  return extractRoleMatch(cleanTitle, true).role;
}

/** Whether a posting represents a software, infrastructure, security, data, or AI engineering role. */
export function isSoftwareRole(title: string, department = ''): boolean {
  const cleanTitle = title.trim().replaceAll(/\s+/gu, ' ');
  if (!cleanTitle) {
    return false;
  }
  const primaryRole = primaryRoleOf(cleanTitle);
  if (!primaryRole || hasNonSoftwarePrimaryRole(primaryRole)) {
    return false;
  }
  const cleanDept = department.trim().replaceAll(/\s+/gu, ' ');
  const conflictingDept = Boolean(
    cleanDept &&
    SoftwareRolePatterns.nonSweDept.test(cleanDept) &&
    !SoftwareRolePatterns.engineeringDept.test(cleanDept),
  );
  const specialtyMatch = matchSpecialtyRole(primaryRole);
  if (
    SoftwareRolePatterns.explicitSoftwareTitle.test(primaryRole) ||
    specialtyMatch === 'explicit'
  ) {
    return !conflictingDept;
  }
  if (
    SoftwareRolePatterns.domainSensitiveEngineeringTitle.test(primaryRole) ||
    specialtyMatch === 'domain'
  ) {
    return !conflictingDept && !hasNonSoftwareQualifier(cleanTitle);
  }
  if (
    hasNonSoftwareQualifier(cleanTitle) ||
    !hasRoleToken(SoftwareRolePatterns.genericEngineer, primaryRole) ||
    conflictingDept
  ) {
    return false;
  }
  if (SoftwareRolePatterns.engineeringDept.test(cleanDept)) {
    return true;
  }
  // Senior/Staff/Principal/Founding/Lead Engineer without a conflicting non-SWE department is standard at tech startups.
  return cleanDept === '' && SoftwareRolePatterns.genericSeniorEngineer.test(primaryRole);
}
