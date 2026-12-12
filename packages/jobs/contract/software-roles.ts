/**
 * Shared classifier for software and AI/ML/infrastructure engineering roles.
 * Used on both the server (board summary indexing) and client (Companies table
 * SWE counts, freshness, and nested table filtering).
 */

const explicitSoftwareTitle =
  /\b(?:software (?:(?:qa|test|quality) )?(?:engineer|developer|architect|programmer|lead|intern)|swe|sde|sdet|(?:front[- ]?end|back[- ]?end|full[- ]?stack) (?:engineer|developer|architect|programmer|lead|intern|manager|director)|web (?:engineer|developer)|mobile (?:engineer|developer)|(?:ios|android) (?:engineer|developer)|distributed systems (?:engineer|developer|architect|lead|manager|intern)|sre|site reliability (?:engineer|architect|lead|manager|director|intern)|devops|devsecops|mlops|cloud engineer|data engineer|machine learning (?:engineer|scientist)|ml engineer|ai (?:systems )?(?:engineer|researcher|architect|scientist)|llm engineer|(?:application security|product security) engineer|compiler engineer|kernel engineer|graphics engineer|firmware engineer|embedded software (?:engineer|developer|architect|lead|manager|intern)|developer advocate|developer (?:experience|relations|tools) (?:engineer|developer|architect|lead|manager|director|intern)|release engineer|build engineer)\b/iu;

const domainSensitiveEngineeringTitle =
  /\b(?:platform engineer|infrastructure engineer|systems? (?:engineer|developer|programmer)|security engineer|embedded (?:engineer|systems)|founding (?:engineer|developer)|qa (?:automation )?engineer|test (?:automation )?engineer|tech(?:nical)? lead)\b/iu;

const explicitSoftwareSpecialty =
  /^(?:(?:software|web|mobile|ios|android|cloud|data|ml|machine learning|ai|compiler|kernel|graphics|firmware|release|build|embedded software|front[- ]?end|back[- ]?end|full[- ]?stack|distributed systems|site reliability) (?:engineering|development)|front[- ]?end|back[- ]?end|full[- ]?stack|developer (?:experience|relations|tools)|sre|devops|devsecops|mlops|swe|sde|sdet)$/iu;

const domainSensitiveSpecialty =
  /^(?:(?:platform|infrastructure|systems?|security|qa|test|embedded) )?engineering$/iu;

const nonSoftwareDiscipline =
  /\b(?:mechanical|electrical|civil|chemical|structural|manufacturing|industrial|optical|process|facilities|audio|broadcast|recording|aerospace|biomedical|environmental|geotechnical|petroleum|hardware|electronics|silicon|asic|fpga|pcb|rf|analog|thermal|acoustic|materials|metallurgical|nuclear|mining|marine|mechatronics|avionics|propulsion|electro-?mechanical|photonics|semiconductor|power electronics|hvac)\b/iu;

const nonSoftwareDisciplineRole =
  /\b(?:mechanical|electrical|civil|chemical|structural|manufacturing|industrial|optical|process|facilities|audio|broadcast|recording|aerospace|biomedical|environmental|geotechnical|petroleum|hardware|electronics|silicon|asic|fpga|pcb|rf|analog|thermal|acoustic|materials|metallurgical|nuclear|mining|marine|mechatronics|avionics|propulsion|electro-?mechanical|photonics|semiconductor|power electronics|hvac) (?:(?:design|systems?|test|qa|quality|validation|verification|reliability|hardware|automation|production|process|project|field|operations|controls?|integration|safety|power|packaging|tooling|infrastructure|platform) )?(?:engineer(?:ing)?(?: (?:manager|director|lead|intern))?|technician|architect|specialist|manager|director|lead|intern)\b/iu;

const nonSoftwareEngineeringRole =
  /\b(?:sales|solutions?|customer|support|field) (?:engineer|engineering|architect|developer)\b/iu;

const nonSoftwareOccupation =
  /\b(?:account executive|recruiter|recruiting|talent acquisition|technical writer|sales (?:manager|rep|representative|director|lead|specialist|associate|development)|customer success|(?:product|brand|growth|content|field) marketing|(?:product|program|project|technical program|operations) manager|coordinator|(?:general )?counsel|attorney|accountant|controller|payroll|executive assistant|office manager|help desk|desktop support|network technician|quality assurance technician|(?:product|brand|graphic|ux|ui|web|visual|interaction|front[- ]?end) designer|copywriter)\b/iu;

const engineeringDept =
  /\b(?:engineering|software|technology|tech|r&d|research & development|platform|infrastructure|data & ai|ai & ml)\b/iu;

const nonSweDept =
  /\b(?:sales|solutions|customer|support|marketing|finance|legal|people|human resources|hr|talent|recruiting|design|facilities|operations)\b/iu;

const genericEngineer = /\b(?:engineer|developer|programmer|architect|swe)\b/iu;

const developerTeamNoun =
  /\bdeveloper (?:tools|experience|relations|marketing|ecosystem|community|education|portal|platform|enablement|operations|programs?)\b/giu;

const roleSegmentHint =
  /\b(?:engineer(?:ing)?|developer|programmer|architect|scientist|researcher|manager|director|vp|vice president|svp|evp|head|lead|intern|fellow|apprentice|co-?op|technician|specialist|designer|writer|consultant|recruiter|recruiting|counsel|attorney|accountant|controller|copywriter|executive|coordinator|analyst|representative|rep|advocate|strategist|editor|planner|producer|officer|administrator|swe|sde|sdet|sre|devops|devsecops|mlops)\b/iu;

const trailingMetadataWord =
  / (?:remote|hybrid|on[- ]?site|in[- ]?office|in[- ]?person|distributed|global|us|usa|u\.s\.|u\.s\.a\.|uk|u\.k\.|eu|canada|emea|apac|latam|full[- ]?time|part[- ]?time|contract|temporary|temp|i{1,3}|iv|vi?|[1-9]|(?:ic|[lpmets])[1-9])$/iu;

const leadingMetadataWord =
  /^(?:remote|hybrid|on[- ]?site|in[- ]?office|in[- ]?person|global|us|usa|u\.s\.|u\.s\.a\.|uk|u\.k\.|eu|canada|emea|apac|latam|full[- ]?time|part[- ]?time|contract|temporary|temp|(?:ic|[lpmets])[1-9]) /iu;

const roleEndingHint =
  /\b(?:engineer(?:ing)?|developer|programmer|architect|scientist|researcher|manager|director|vp|vice president|svp|evp|head|lead|intern|fellow|apprentice|co-?op|technician|specialist|designer|writer|consultant|recruiter|recruiting|counsel|attorney|accountant|controller|copywriter|executive|coordinator|analyst|representative|rep|advocate|strategist|editor|planner|producer|officer|administrator|swe|sde|sdet|sre|devops|devsecops|mlops)(?: (?:i{1,3}|iv|vi?|[1-9]|(?:ic|[lpmets])[1-9]))?$/iu;

const standalonePrefix =
  /^(?:(?:(?:senior|sr\.?|junior|jr\.?|associate|staff|principal|executive|group|distinguished|chief|interim|acting|founding) )?(?:intern|fellow|apprentice|co-?op|manager|director|vp|vice president|svp|evp|head|lead)|internship|(?:new|university|campus) grad(?:uate)?|early career|entry[- ]?level|campus(?: hire)?|university hire|rotational(?: program)?|senior|sr\.?|junior|jr\.?|associate|staff|principal|founding|distinguished)$/iu;

const leadingStandalonePrefix =
  /^(?:(?:(?:senior|sr\.?|junior|jr\.?|associate|staff|principal|executive|group|distinguished|chief|interim|acting|founding) )?(?:intern|fellow|apprentice|co-?op|manager|director|vp|vice president|svp|evp|head|lead)|internship|(?:new|university|campus) grad(?:uate)?|early career|entry[- ]?level|campus(?: hire)?|university hire|rotational(?: program)?|senior|sr\.?|junior|jr\.?|associate|staff|principal|founding|distinguished)(?: (?:of|in))? /iu;

const trailingRoleSuffix =
  / (?:engineer|developer|programmer|architect|manager|director|senior vice president|executive vice president|vice president|vp|svp|evp|head|lead|intern|fellow|apprentice|co-?op|internship)$/iu;

const genericSeniorEngineer =
  /\b(?:senior|sr\.?|staff|principal|founding|lead|associate) engineer\b/iu;

const seasonOrYearToken =
  /\b(?:summer|fall|winter|spring(?![- ]?(?:boot|framework|mvc)\b)|20\d{2}(?:[/-](?:20)?\d{2})?)\b/giu;

const ignorableMetadataSegment =
  /^(?:remote|hybrid|on[- ]?site|in[- ]?office|in[- ]?person|distributed|global|us|usa|u\.s\.|u\.s\.a\.|uk|u\.k\.|eu|canada|emea|apac|latam|full[- ]?time|part[- ]?time|contract|temporary|temp|i{1,3}|iv|vi?|[1-9]|(?:ic|[lpmets])[1-9])$/iu;

function isCompactSep(ch: string): boolean {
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
      result += text[i];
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
    result += j > i + 1 ? '-' : text[i];
    i = j;
  }
  return result;
}

function stripCohortFromSegment(segment: string): string {
  return trimEdgeSeparators(
    collapseCompactSeparators(segment.replaceAll(seasonOrYearToken, '').replaceAll(/\s+/gu, ' ')),
  );
}

function stripOuterMetadataWords(text: string): string {
  let current = text.trim();
  let match = leadingMetadataWord.exec(current);
  while (match) {
    current = current.slice(match[0].length).trim();
    match = leadingMetadataWord.exec(current);
  }
  match = trailingMetadataWord.exec(current);
  while (match) {
    current = current.slice(0, match.index).trim();
    match = trailingMetadataWord.exec(current);
  }
  return current;
}

function isMetadataWords(text: string): boolean {
  const stripped = stripOuterMetadataWords(text);
  return !stripped || ignorableMetadataSegment.test(stripped);
}

function findCompactSplit(
  text: string,
  predicate: (left: string, rest: string) => boolean,
): { left: string; rest: string } | undefined {
  for (let i = 1; i < text.length - 1; i += 1) {
    if (
      !isCompactSep(text[i]) ||
      (text[i - 1] >= '0' && text[i - 1] <= '9' && text[i + 1] >= '0' && text[i + 1] <= '9')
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
    nonSoftwareDisciplineRole.test(primaryRole) ||
    nonSoftwareEngineeringRole.test(primaryRole) ||
    nonSoftwareOccupation.test(primaryRole)
  );
}

function splitNonPrefixCompact(segment: string): string {
  const split = findCompactSplit(segment, (left) => {
    const cleaned = stripOuterMetadataWords(left);
    return Boolean(cleaned && (roleEndingHint.test(cleaned) || hasNonSoftwarePrimaryRole(cleaned)));
  });
  return split ? stripOuterMetadataWords(split.left) : segment;
}

function stripParentheticals(text: string): string {
  let result = '';
  let depth = 0;
  for (const ch of text) {
    if (ch === '(') {
      depth += 1;
    } else if (ch === ')' && depth > 0) {
      depth -= 1;
    } else if (depth === 0) {
      result += ch;
    }
  }
  return result.trim().replaceAll(/\s+/gu, ' ');
}

function hasRoleToken(pattern: RegExp, text: string): boolean {
  return pattern.test(text.replaceAll(developerTeamNoun, ''));
}

function splitLeadingPrefixCompact(segment: string): { prefix: string; rest: string } | undefined {
  const split = findCompactSplit(stripLeadingCompactMetadata(segment), (left, rest) =>
    Boolean(rest && standalonePrefix.test(stripOuterMetadataWords(left))),
  );
  return split ? { prefix: stripOuterMetadataWords(split.left), rest: split.rest } : undefined;
}

function extractStandalonePrefix(segment: string): string | undefined {
  let current = cleanSegmentEdges(segment);
  if (!current || standalonePrefix.test(current)) {
    return current || undefined;
  }
  let split = splitLeadingPrefixCompact(current);
  while (split) {
    const effectivePrefix = split.prefix;
    current = cleanSegmentEdges(split.rest);
    if (!current || isIgnorableMetadataSegment(current)) {
      return effectivePrefix;
    }
    if (standalonePrefix.test(current)) {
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
  if (explicitSoftwareSpecialty.test(text)) {
    return 'explicit';
  }
  return domainSensitiveSpecialty.test(text) ? 'domain' : undefined;
}

function matchSpecialtyRole(candidate: string): 'explicit' | 'domain' | undefined {
  let rest = stripOuterMetadataWords(candidate);
  let match = leadingStandalonePrefix.exec(rest);
  while (match) {
    rest = stripOuterMetadataWords(rest.slice(match[0].length));
    const kind = specialtyKindOf(rest);
    if (kind) {
      return kind;
    }
    match = leadingStandalonePrefix.exec(rest);
  }
  const suffixMatch = trailingRoleSuffix.exec(rest);
  return suffixMatch ? specialtyKindOf(rest.slice(0, suffixMatch.index).trim()) : undefined;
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
      hasRoleToken(roleSegmentHint, part) ||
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
      const nextSegment = segments[j];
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
    return { role: compactRole, kind: 'role' };
  }
  return { role: splitNonPrefixCompact(stripLeadingCompactMetadata(segment)), kind: 'role' };
}

function isRecognizedRole(candidate: string): boolean {
  return (
    hasNonSoftwarePrimaryRole(candidate) ||
    explicitSoftwareTitle.test(candidate) ||
    domainSensitiveEngineeringTitle.test(candidate) ||
    Boolean(matchSpecialtyRole(candidate)) ||
    hasRoleToken(genericEngineer, candidate)
  );
}

function hasNonSoftwareQualifier(cleanTitle: string): boolean {
  return (
    nonSoftwareDiscipline.test(cleanTitle) ||
    nonSoftwareEngineeringRole.test(cleanTitle) ||
    nonSoftwareOccupation.test(cleanTitle)
  );
}

function primaryRoleOf(cleanTitle: string): string {
  const withoutParens = stripParentheticals(cleanTitle);
  if (!withoutParens || !stripCohortFromSegment(withoutParens)) {
    return extractRoleMatch(cleanTitle, true).role;
  }
  const match = extractRoleMatch(withoutParens, false);
  if (match.kind !== 'prefix') {
    return match.role;
  }
  const withParens = extractRoleMatch(cleanTitle, true).role;
  const parenRole = withParens.replace(leadingStandalonePrefix, '');
  if (
    !isRecognizedRole(match.role) ||
    hasNonSoftwarePrimaryRole(withParens) ||
    hasNonSoftwareQualifier(withParens) ||
    (hasRoleToken(roleSegmentHint, parenRole) && !isRecognizedRole(withParens))
  ) {
    return withParens;
  }
  return match.role;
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
    cleanDept && nonSweDept.test(cleanDept) && !engineeringDept.test(cleanDept),
  );
  const specialtyMatch = matchSpecialtyRole(primaryRole);
  if (explicitSoftwareTitle.test(primaryRole) || specialtyMatch === 'explicit') {
    return !conflictingDept;
  }
  if (domainSensitiveEngineeringTitle.test(primaryRole) || specialtyMatch === 'domain') {
    return !conflictingDept && !hasNonSoftwareQualifier(cleanTitle);
  }
  if (
    hasNonSoftwareQualifier(cleanTitle) ||
    !hasRoleToken(genericEngineer, primaryRole) ||
    conflictingDept
  ) {
    return false;
  }
  if (engineeringDept.test(cleanDept)) {
    return true;
  }
  // Senior/Staff/Principal/Founding/Lead Engineer without a conflicting non-SWE department is standard at tech startups.
  return cleanDept === '' && genericSeniorEngineer.test(primaryRole);
}
