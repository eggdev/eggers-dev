/**
 * Shared classifier for software and AI/ML/infrastructure engineering roles.
 * Used on both the server (board summary indexing) and client (Companies table
 * SWE counts, freshness, and nested table filtering).
 */

const explicitSoftwareTitle =
  /\b(?:software\s+(?:(?:qa|test|quality)\s+)?(?:engineer|developer|architect|programmer|lead|intern)|software\s+(?:engineering|development)\s+(?:engineer|developer|manager|director|lead|intern|fellow|apprentice|co-?op|architect)|(?:director|vp|vice\s+president|svp|evp|head|manager)\s+of\s+software\s+(?:engineering|development)|swe|sde|sdet|(?:front[- ]?end|back[- ]?end|full[- ]?stack)\s+(?:engineer(?:ing)?|developer|architect|programmer|lead|intern|manager|director)|(?:senior|sr\.?|staff|principal|lead|junior|jr\.?)\s+(?:front[- ]?end|back[- ]?end|full[- ]?stack)|web\s+(?:engineer|developer)|mobile\s+(?:engineer|developer)|(?:ios|android)\s+(?:engineer|developer)|distributed\s+systems\s+(?:engineer|developer|architect|lead|manager|intern)|sre|site\s+reliability\s+(?:engineer(?:ing)?|architect|lead|manager|director|intern)|devops|devsecops|mlops|cloud\s+engineer|data\s+engineer|machine\s+learning\s+(?:engineer|scientist)|ml\s+engineer|ai\s+(?:systems\s+)?(?:engineer|researcher|architect|scientist)|llm\s+engineer|(?:application\s+security|product\s+security)\s+engineer|compiler\s+engineer|kernel\s+engineer|graphics\s+engineer|firmware\s+engineer|embedded\s+software\s+(?:engineer|developer|architect|lead|manager|intern)|developer\s+(?:experience|relations|advocate|tools)|release\s+engineer|build\s+engineer)\b/iu;

const invertedSoftwareTitle =
  /\b(?:intern|fellow|apprentice|co-?op)(?:\s*[-,/]\s*|\s+in\s+)software\s+(?:engineering|development)\b/iu;

const domainSensitiveEngineeringTitle =
  /\b(?:platform\s+engineer|infrastructure\s+engineer|systems?\s+(?:engineer|developer|programmer)|security\s+engineer|embedded\s+(?:engineer|systems)|founding\s+(?:engineer|developer)|qa\s+(?:automation\s+)?engineer|test\s+(?:automation\s+)?engineer|engineering\s+(?:manager|director|lead)|(?:director|vp|vice\s+president|svp|evp|head)\s+of\s+engineering|tech(?:nical)?\s+lead)\b/iu;

const nonSoftwareDiscipline =
  /\b(?:mechanical|electrical|civil|chemical|structural|manufacturing|industrial|optical|process|facilities|audio|broadcast|recording|aerospace|biomedical|environmental|geotechnical|petroleum|hardware|electronics|silicon|asic|fpga|pcb|rf|analog|thermal|acoustic|materials|metallurgical|nuclear|mining|marine|mechatronics|avionics|propulsion|electro-?mechanical|photonics|semiconductor|power\s+electronics|hvac)\b/iu;

const nonSoftwareDisciplineRole =
  /\b(?:mechanical|electrical|civil|chemical|structural|manufacturing|industrial|optical|process|facilities|audio|broadcast|recording|aerospace|biomedical|environmental|geotechnical|petroleum|hardware|electronics|silicon|asic|fpga|pcb|rf|analog|thermal|acoustic|materials|metallurgical|nuclear|mining|marine|mechatronics|avionics|propulsion|electro-?mechanical|photonics|semiconductor|power\s+electronics|hvac)\s+(?:(?:design|systems?|test|qa|quality|validation|verification|reliability|hardware|automation|production|process|project|field|operations|controls?|integration|safety|power|packaging|tooling|infrastructure|platform)\s+)?(?:engineer(?:ing)?(?:\s+(?:manager|director|lead|intern))?|technician|architect|specialist|manager|director|lead|intern)\b/iu;

const nonSoftwareEngineeringRole =
  /\b(?:sales|solutions?|customer|support|field)\s+(?:engineer|engineering|architect|developer)\b/iu;

const nonSoftwareOccupation =
  /\b(?:account\s+executive|recruiter|recruiting|sales\s+(?:manager|rep|representative|director|lead|specialist|associate|development)|customer\s+success|(?:product|brand|growth|content|field)\s+marketing|(?:general\s+)?counsel|attorney|accountant|controller|payroll|executive\s+assistant|office\s+manager|help\s+desk|desktop\s+support|network\s+technician|quality\s+assurance\s+technician|(?:product|brand|graphic|ux|ui|web|visual|interaction|front[- ]?end)\s+designer|copywriter)\b/iu;

const engineeringDept =
  /\b(?:engineering|software|technology|tech|r&d|research\s+&\s+development|platform|infrastructure|data\s+&\s+ai|ai\s+&\s+ml)\b/iu;

const nonSweDept =
  /\b(?:sales|solutions|customer|support|marketing|finance|legal|people|human\s+resources|hr|talent|recruiting|design|facilities|operations)\b/iu;

const genericEngineer = /\b(?:engineer|developer|programmer|architect|swe)\b/iu;

const roleSegmentHint =
  /\b(?:engineer(?:ing)?|developer|programmer|architect|scientist|researcher|manager|director|vp|vice\s+president|svp|evp|head|lead|intern|fellow|apprentice|co-?op|technician|specialist|designer|recruiter|recruiting|counsel|attorney|accountant|controller|copywriter|executive|coordinator|analyst|representative|rep|advocate|swe|sde|sdet|sre|devops|devsecops|mlops)\b/iu;

const genericSeniorEngineer =
  /\b(?:senior|sr\.?|staff|principal|founding|lead|associate)\s+engineer\b/iu;

function primaryRoleOf(cleanTitle: string): string {
  const segments = cleanTitle
    .split(/[,|–—()]|\s+-\s+|\s+\/\s+/u)
    .map((part) => part.trim())
    .filter(Boolean);
  return segments.find((part) => roleSegmentHint.test(part)) ?? cleanTitle;
}

function hasNonSoftwarePrimaryRole(primaryRole: string): boolean {
  return (
    nonSoftwareDisciplineRole.test(primaryRole) ||
    nonSoftwareEngineeringRole.test(primaryRole) ||
    nonSoftwareOccupation.test(primaryRole)
  );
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
  const cleanTitle = title.trim();
  if (!cleanTitle) {
    return false;
  }
  const primaryRole = primaryRoleOf(cleanTitle);
  if (hasNonSoftwarePrimaryRole(primaryRole)) {
    return false;
  }
  const cleanDept = department.trim();
  const conflictingDept = Boolean(
    cleanDept && nonSweDept.test(cleanDept) && !engineeringDept.test(cleanDept),
  );
  if (explicitSoftwareTitle.test(primaryRole)) {
    return !conflictingDept;
  }
  if (invertedSoftwareTitle.test(cleanTitle) && !nonSoftwareDiscipline.test(primaryRole)) {
    return !conflictingDept;
  }
  if (domainSensitiveEngineeringTitle.test(primaryRole)) {
    return !conflictingDept && !hasNonSoftwareQualifier(cleanTitle);
  }
  if (
    hasNonSoftwareQualifier(cleanTitle) ||
    !genericEngineer.test(primaryRole) ||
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
