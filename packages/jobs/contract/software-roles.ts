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

const trailingLevelSuffix = / (?:i{1,3}|iv|vi?|[1-9]|(?:ic|[lpmets])[1-9])$/iu;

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

function isDigitChar(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function trimEdgeSeparators(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && (text[start] === ' ' || text[start] === '-' || text[start] === '/')) {
    start += 1;
  }
  while (end > start && (text[end - 1] === ' ' || text[end - 1] === '-' || text[end - 1] === '/')) {
    end -= 1;
  }
  return text.slice(start, end);
}

function stripCohortFromSegment(segment: string): string {
  const withoutCohort = segment
    .replaceAll(seasonOrYearToken, '')
    .replaceAll(/\s+/gu, ' ')
    .replaceAll(/[/-](?: ?[/-])+/gu, '-');
  return trimEdgeSeparators(withoutCohort);
}

function stripLeadingCompactMetadata(segment: string): string {
  let current = trimEdgeSeparators(segment);
  for (let i = 1; i < current.length - 1; i += 1) {
    const ch = current[i];
    if (ch !== '/' && ch !== '-') {
      continue;
    }
    if (isDigitChar(current[i - 1]) && isDigitChar(current[i + 1])) {
      continue;
    }
    const left = current.slice(0, i).trim();
    if (ignorableMetadataSegment.test(left)) {
      current = trimEdgeSeparators(current.slice(i + 1));
      i = 0;
    }
  }
  return current;
}

function hasNonSoftwarePrimaryRole(primaryRole: string): boolean {
  return (
    nonSoftwareDisciplineRole.test(primaryRole) ||
    nonSoftwareEngineeringRole.test(primaryRole) ||
    nonSoftwareOccupation.test(primaryRole)
  );
}

function splitNonPrefixCompact(segment: string): string {
  for (let i = 1; i < segment.length - 1; i += 1) {
    const ch = segment[i];
    if (ch !== '/' && ch !== '-') {
      continue;
    }
    if (isDigitChar(segment[i - 1]) && isDigitChar(segment[i + 1])) {
      continue;
    }
    const left = segment.slice(0, i).trim();
    if (left && (roleEndingHint.test(left) || hasNonSoftwarePrimaryRole(left))) {
      return left;
    }
  }
  return segment;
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

function hasGenericEngineerRole(text: string): boolean {
  return genericEngineer.test(text.replaceAll(developerTeamNoun, ''));
}

function hasRoleSegmentHint(part: string): boolean {
  return roleSegmentHint.test(part.replaceAll(developerTeamNoun, ''));
}

function splitLeadingPrefixCompact(segment: string): { prefix: string; rest: string } | undefined {
  const cleaned = stripLeadingCompactMetadata(segment);
  for (let i = 1; i < cleaned.length - 1; i += 1) {
    const ch = cleaned[i];
    if (ch !== '/' && ch !== '-') {
      continue;
    }
    if (isDigitChar(cleaned[i - 1]) && isDigitChar(cleaned[i + 1])) {
      continue;
    }
    const left = cleaned.slice(0, i).trim();
    if (standalonePrefix.test(left)) {
      const rest = trimEdgeSeparators(cleaned.slice(i + 1));
      if (rest) {
        return { prefix: left, rest };
      }
    }
  }
  return undefined;
}

function combinePrefixWithRight(prefix: string, right: string): string {
  let effectivePrefix = prefix;
  let current = stripLeadingCompactMetadata(right);
  let nextSplit = current ? splitLeadingPrefixCompact(current) : undefined;
  while (nextSplit) {
    effectivePrefix = nextSplit.prefix;
    current = stripLeadingCompactMetadata(nextSplit.rest);
    nextSplit = current ? splitLeadingPrefixCompact(current) : undefined;
  }
  if (!current) {
    return effectivePrefix;
  }
  const compact = splitNonPrefixCompact(current);
  return compact ? `${effectivePrefix} ${compact}` : effectivePrefix;
}

function matchCompactPrefix(segment: string): string | undefined {
  const split = splitLeadingPrefixCompact(segment);
  return split ? combinePrefixWithRight(split.prefix, split.rest) : undefined;
}

function matchSpecialtyRole(candidate: string): 'explicit' | 'domain' | undefined {
  let rest = candidate.replace(trailingLevelSuffix, '').trim();
  let match = leadingStandalonePrefix.exec(rest);
  while (match) {
    rest = rest.slice(match[0].length);
    if (explicitSoftwareSpecialty.test(rest)) {
      return 'explicit';
    }
    if (domainSensitiveSpecialty.test(rest)) {
      return 'domain';
    }
    match = leadingStandalonePrefix.exec(rest);
  }
  const suffixMatch = trailingRoleSuffix.exec(rest);
  if (!suffixMatch) {
    return undefined;
  }
  const core = rest.slice(0, suffixMatch.index).trim();
  if (explicitSoftwareSpecialty.test(core)) {
    return 'explicit';
  }
  return domainSensitiveSpecialty.test(core) ? 'domain' : undefined;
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
      hasRoleSegmentHint(part) ||
      hasNonSoftwarePrimaryRole(part) ||
      standalonePrefix.test(part) ||
      Boolean(matchCompactPrefix(part)),
  );
  const segment = index === -1 ? undefined : segments[index];
  if (!segment) {
    return { role: segments[0] ?? '', kind: 'none' };
  }
  if (standalonePrefix.test(segment)) {
    let effectivePrefix = segment;
    for (let j = index + 1; j < segments.length; j += 1) {
      const nextSegment = segments[j];
      if (ignorableMetadataSegment.test(nextSegment)) {
        continue;
      }
      if (standalonePrefix.test(nextSegment)) {
        effectivePrefix = nextSegment;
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
    hasGenericEngineerRole(candidate)
  );
}

function primaryRoleOf(cleanTitle: string): string {
  const withoutParens = stripParentheticals(cleanTitle);
  if (!withoutParens || !stripCohortFromSegment(withoutParens)) {
    return extractRoleMatch(cleanTitle, true).role;
  }
  const match = extractRoleMatch(withoutParens, false);
  if (match.kind !== 'prefix' || isRecognizedRole(match.role)) {
    return match.role;
  }
  return extractRoleMatch(cleanTitle, true).role;
}

function hasNonSoftwareQualifier(cleanTitle: string): boolean {
  return (
    nonSoftwareDiscipline.test(cleanTitle) ||
    nonSoftwareEngineeringRole.test(cleanTitle) ||
    nonSoftwareOccupation.test(cleanTitle)
  );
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
    !hasGenericEngineerRole(primaryRole) ||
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
