/**
 * Shared classifier for software and AI/ML/infrastructure engineering roles.
 * Used on both the server (board summary indexing) and client (Companies table
 * SWE counts, freshness, and nested table filtering).
 */

const concreteSoftwareTitle =
  /\b(?:software\s+(?:engineer(?:ing)?\s+(?:manager|director|lead)|engineer|developer|architect|programmer|lead|intern)|swe|front[- ]?end|back[- ]?end|full[- ]?stack|web\s+(?:engineer|developer)|mobile\s+(?:engineer|developer)|(?:ios|android)\s+(?:engineer|developer)|platform\s+engineer|infrastructure\s+engineer|distributed\s+systems|systems?\s+(?:engineer|developer|programmer)|sre|site\s+reliability|devops|devsecops|cloud\s+engineer|data\s+engineer|machine\s+learning\s+(?:engineer|scientist)|ml\s+engineer|ai\s+(?:engineer|researcher|systems)|llm\s+engineer|(?:security|product\s+security|application\s+security)\s+engineer|compiler\s+engineer|kernel\s+engineer|graphics\s+engineer|firmware\s+engineer|embedded\s+(?:software|engineer|systems)|developer\s+(?:experience|relations|advocate|tools)|founding\s+(?:engineer|developer)|release\s+engineer|build\s+engineer|qa\s+(?:automation\s+)?engineer|test\s+(?:automation\s+)?engineer|sdet)\b/iu;

const engineeringLeadershipTitle =
  /\b(?:engineering\s+manager|head\s+of\s+engineering|vp\s+of\s+engineering|tech(?:nical)?\s+lead)\b/iu;

const nonSoftwareDiscipline =
  /\b(?:mechanical|electrical|civil|chemical|structural|manufacturing|industrial|optical|process|facilities|audio|broadcast|recording|aerospace|biomedical|environmental|geotechnical|petroleum)\b/iu;

const nonSoftwareDisciplineRole =
  /\b(?:mechanical|electrical|civil|chemical|structural|manufacturing|industrial|optical|process|facilities|audio|broadcast|recording|aerospace|biomedical|environmental|geotechnical|petroleum)\s+(?:design\s+)?(?:engineer(?:ing)?(?:\s+(?:manager|director|lead))?|technician|architect|specialist|manager|lead)\b/iu;

const nonSoftwareEngineeringRole =
  /\b(?:sales|solutions?|customer|support|field)\s+(?:engineer|engineering|architect|developer)\b/iu;

const nonSoftwareOccupation =
  /\b(?:account\s+executive|recruiter|recruiting|sales\s+(?:manager|rep|representative|director|lead|specialist|associate|development)|customer\s+success|(?:product|brand|growth|content|field)\s+marketing|(?:general\s+)?counsel|attorney|accountant|controller|payroll|executive\s+assistant|office\s+manager|help\s+desk|desktop\s+support|network\s+technician|quality\s+assurance\s+technician|(?:product|brand|graphic|ux|ui)\s+designer|copywriter)\b/iu;

const engineeringDept =
  /\b(?:engineering|software|technology|tech|r&d|research\s+&\s+development|platform|infrastructure|data\s+&\s+ai|ai\s+&\s+ml)\b/iu;

const nonSweDept =
  /\b(?:sales|solutions|customer|support|marketing|finance|legal|people|human\s+resources|hr|talent|recruiting|design|facilities|operations)\b/iu;

const genericEngineer = /\b(?:engineer|developer|programmer|architect|swe)\b/iu;

/** Whether a posting represents a software, infrastructure, security, data, or AI engineering role. */
export function isSoftwareRole(title: string, department = ''): boolean {
  const cleanTitle = title.trim();
  if (!cleanTitle) {
    return false;
  }
  if (
    nonSoftwareDisciplineRole.test(cleanTitle) ||
    nonSoftwareEngineeringRole.test(cleanTitle) ||
    nonSoftwareOccupation.test(cleanTitle)
  ) {
    return false;
  }
  const cleanDept = department.trim();
  const conflictingDept = Boolean(
    cleanDept && nonSweDept.test(cleanDept) && !engineeringDept.test(cleanDept),
  );
  if (concreteSoftwareTitle.test(cleanTitle)) {
    return !conflictingDept;
  }
  if (engineeringLeadershipTitle.test(cleanTitle)) {
    return !conflictingDept && !nonSoftwareDiscipline.test(cleanTitle);
  }
  if (
    nonSoftwareDiscipline.test(cleanTitle) ||
    !genericEngineer.test(cleanTitle) ||
    conflictingDept
  ) {
    return false;
  }
  if (engineeringDept.test(cleanDept)) {
    return true;
  }
  // Senior/Staff/Principal/Founding/Lead Engineer without a conflicting non-SWE department is standard at tech startups.
  return (
    cleanDept === '' &&
    /\b(?:senior|sr\.?|staff|principal|founding|lead|associate)\s+engineer\b/iu.test(cleanTitle)
  );
}
