/**
 * Shared classifier for software and AI/ML/infrastructure engineering roles.
 * Used on both the server (board summary indexing) and client (Companies table
 * SWE counts, freshness, and nested table filtering).
 */

const explicitSoftwareTitle =
  /\b(?:software (?:(?:qa|test|quality) )?(?:engineer|developer|architect|programmer|lead|intern)|software (?:engineering|development) (?:engineer|developer|manager|director|lead|intern|fellow|apprentice|co-?op|architect)|(?:director|vp|vice president|svp|evp|head|manager|lead|intern|fellow|apprentice|co-?op|(?:(?:summer|fall|winter|spring) )?internship|(?:new|university|campus) grad(?:uate)?)(?: (?:of|in))? (?:software|web|mobile|ios|android|cloud|data|ml|machine learning|ai|compiler|kernel|graphics|firmware|release|build|embedded software|front[- ]?end|back[- ]?end|full[- ]?stack|distributed systems|site reliability) (?:engineering|development)|swe|sde|sdet|(?:front[- ]?end|back[- ]?end|full[- ]?stack) (?:engineer(?:ing)?|developer|architect|programmer|lead|intern|manager|director)|(?:senior|sr\.?|staff|principal|lead|junior|jr\.?|intern|fellow|apprentice|co-?op|manager|director|head|vp|founding|associate|distinguished) (?:front[- ]?end|back[- ]?end|full[- ]?stack)|web (?:engineer|developer)|mobile (?:engineer|developer)|(?:ios|android) (?:engineer|developer)|distributed systems (?:engineer|developer|architect|lead|manager|intern)|sre|site reliability (?:engineer(?:ing)?|architect|lead|manager|director|intern)|devops|devsecops|mlops|cloud engineer|data engineer|machine learning (?:engineer|scientist)|ml engineer|ai (?:systems )?(?:engineer|researcher|architect|scientist)|llm engineer|(?:application security|product security) engineer|compiler engineer|kernel engineer|graphics engineer|firmware engineer|embedded software (?:engineer|developer|architect|lead|manager|intern)|developer advocate|developer (?:experience|relations|tools) (?:engineer(?:ing)?|developer|architect|lead|manager|director|intern)|(?:director|vp|vice president|svp|evp|head|manager|lead|intern|fellow|apprentice|co-?op)(?: (?:of|in))? developer (?:experience|relations|tools)|release engineer|build engineer)\b/iu;

const domainSensitiveEngineeringTitle =
  /\b(?:platform engineer|infrastructure engineer|systems? (?:engineer|developer|programmer)|security engineer|embedded (?:engineer|systems)|founding (?:engineer|developer)|qa (?:automation )?engineer|test (?:automation )?engineer|engineering (?:manager|director|lead)|(?:director|vp|vice president|svp|evp|head|manager)(?: of)? engineering|(?:director|vp|vice president|svp|evp|head|manager|lead|intern|fellow|apprentice|co-?op)(?: (?:of|in))? (?:platform|infrastructure|systems?|security|qa|test|embedded) engineering|tech(?:nical)? lead)\b/iu;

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
  /\b(?:engineer(?:ing)?|developer|programmer|architect|scientist|researcher|manager|director|vp|vice president|svp|evp|head|lead|intern|fellow|apprentice|co-?op|technician|specialist|designer|writer|consultant|recruiter|recruiting|counsel|attorney|accountant|controller|copywriter|executive|coordinator|analyst|representative|rep|advocate|swe|sde|sdet|sre|devops|devsecops|mlops)\b/iu;

const roleEndingHint =
  /\b(?:engineer(?:ing)?|developer|programmer|architect|scientist|researcher|manager|director|vp|vice president|svp|evp|head|lead|intern|fellow|apprentice|co-?op|technician|specialist|designer|writer|consultant|recruiter|recruiting|counsel|attorney|accountant|controller|copywriter|executive|coordinator|analyst|representative|rep|advocate|swe|sde|sdet|sre|devops|devsecops|mlops)(?: (?:i{1,3}|iv|vi?|[1-9]|(?:ic|[lpmets])[1-9]))?$/iu;

const standalonePrefix =
  /^(?:(?:(?:senior|sr\.?|junior|jr\.?|associate|staff|principal|executive|group|distinguished|chief|interim|acting|founding) )?(?:intern|fellow|apprentice|co-?op|manager|director|vp|senior vice president|executive vice president|vice president|svp|evp|head|lead)|(?:(?:summer|fall|winter|spring) )?internship|(?:new|university|campus) grad(?:uate)?|early career|entry[- ]?level|campus(?: hire)?|university hire|rotational(?: program)?|senior|sr\.?|junior|jr\.?|associate|staff|principal|founding|distinguished)$/iu;

const genericSeniorEngineer =
  /\b(?:senior|sr\.?|staff|principal|founding|lead|associate) engineer\b/iu;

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

const seasonOrYearToken = /\b(?:summer|fall|winter|spring|20\d{2}(?:[/-](?:20)?\d{2})?)\b/giu;
const leadingSeasonYearToken =
  /^(?:(?:summer|fall|winter|spring)(?: |$)|20\d{2}(?:[/-](?:20)?\d{2})?(?: |[/-]|$))/iu;

function isDigitChar(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

function stripSeasonYear(text: string): string {
  return text.replaceAll(seasonOrYearToken, '').trim().replaceAll(/\s+/gu, ' ');
}

function stripLeadingSeasonYear(text: string): string {
  let current = text.trim();
  let match = leadingSeasonYearToken.exec(current);
  while (match) {
    current = current.slice(match[0].length).trim();
    match = leadingSeasonYearToken.exec(current);
  }
  return current;
}

function combinePrefixWithRight(prefix: string, right: string): string {
  const cleaned = stripLeadingSeasonYear(right);
  const compact = cleaned ? splitNonPrefixCompact(cleaned) : '';
  return compact ? `${prefix} ${compact}` : prefix;
}

function normalizeStandalonePrefix(segment: string): string | undefined {
  if (standalonePrefix.test(segment)) {
    return segment;
  }
  const stripped = stripSeasonYear(segment);
  return stripped && standalonePrefix.test(stripped) ? stripped : undefined;
}

function matchCompactPrefix(segment: string): string | undefined {
  for (let i = 1; i < segment.length - 1; i += 1) {
    const ch = segment[i];
    if (ch !== '/' && ch !== '-') {
      continue;
    }
    if (isDigitChar(segment[i - 1]) && isDigitChar(segment[i + 1])) {
      continue;
    }
    const left = segment.slice(0, i).trim();
    const prefix = normalizeStandalonePrefix(left);
    if (prefix) {
      const right = segment.slice(i + 1).trim();
      if (right) {
        return combinePrefixWithRight(prefix, right);
      }
    }
  }
  return undefined;
}

function extractRoleMatch(
  text: string,
  splitParens: boolean,
): { role: string; kind: 'none' | 'prefix' | 'role' } {
  const segments = text
    .split(splitParens ? /[,|–—()]| - | \/ /u : /[,|–—]| - | \/ /u)
    .map((part) => part.trim())
    .filter(Boolean);
  const index = segments.findIndex(
    (part) =>
      hasRoleSegmentHint(part) ||
      hasNonSoftwarePrimaryRole(part) ||
      Boolean(normalizeStandalonePrefix(part)) ||
      Boolean(matchCompactPrefix(part)),
  );
  const segment = index === -1 ? undefined : segments[index];
  if (!segment) {
    return { role: text, kind: 'none' };
  }
  const normalizedPrefix = normalizeStandalonePrefix(segment);
  if (normalizedPrefix) {
    const nextSegment = segments[index + 1];
    return {
      role: nextSegment ? combinePrefixWithRight(normalizedPrefix, nextSegment) : normalizedPrefix,
      kind: 'prefix',
    };
  }
  const compactRole = matchCompactPrefix(segment);
  if (compactRole) {
    return { role: compactRole, kind: 'role' };
  }
  return { role: splitNonPrefixCompact(segment), kind: 'role' };
}

function isRecognizedRole(candidate: string): boolean {
  return (
    hasNonSoftwarePrimaryRole(candidate) ||
    explicitSoftwareTitle.test(candidate) ||
    domainSensitiveEngineeringTitle.test(candidate) ||
    hasGenericEngineerRole(candidate)
  );
}

function primaryRoleOf(cleanTitle: string): string {
  const withoutParens = stripParentheticals(cleanTitle);
  if (!withoutParens || !stripSeasonYear(withoutParens)) {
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
  if (hasNonSoftwarePrimaryRole(primaryRole)) {
    return false;
  }
  const cleanDept = department.trim().replaceAll(/\s+/gu, ' ');
  const conflictingDept = Boolean(
    cleanDept && nonSweDept.test(cleanDept) && !engineeringDept.test(cleanDept),
  );
  if (explicitSoftwareTitle.test(primaryRole)) {
    return !conflictingDept;
  }
  if (domainSensitiveEngineeringTitle.test(primaryRole)) {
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
