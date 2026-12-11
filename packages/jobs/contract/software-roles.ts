/**
 * Shared classifier for software and AI/ML/infrastructure engineering roles.
 * Used on both the server (board summary indexing) and client (Companies table
 * SWE counts, freshness, and nested table filtering).
 */

const explicitSoftwareTitle =
  /\b(?:software|front[- ]?end|back[- ]?end|full[- ]?stack|web\s+(?:engineer|developer)|mobile\s+(?:engineer|developer)|ios\b|android\b|platform\s+engineer|infrastructure\s+engineer|distributed\s+systems|systems?\s+(?:engineer|developer|programmer)|sre\b|site\s+reliability|devops|devsecops|cloud\s+engineer|data\s+engineer|machine\s+learning\s+(?:engineer|scientist)|ml\s+engineer|ai\s+(?:engineer|researcher|systems)|llm\s+engineer|security\s+engineer|product\s+security|application\s+security|compiler\s+engineer|kernel\s+engineer|graphics\s+engineer|firmware\s+engineer|embedded\s+(?:software|engineer|systems)|developer\s+(?:experience|relations|advocate|tools)|founding\s+(?:engineer|developer)|engineering\s+manager|head\s+of\s+engineering|vp\s+of\s+engineering|tech(?:nical)?\s+lead|release\s+engineer|build\s+engineer|qa\s+(?:automation\s+)?engineer|test\s+(?:automation\s+)?engineer|sdet\b)/iu;

const excludedTitle =
  /\b(?:sales|solutions?|customer|support|field|mechanical|electrical|civil|chemical|manufacturing|industrial|optical|process|quality\s+assurance\s+technician|facilities|audio|broadcast|recording|network\s+technician|help\s+desk|desktop\s+support|recruiter|recruiting|talent|account\s+executive|customer\s+success|marketing|legal|counsel|attorney|finance|accountant|controller|payroll|executive\s+assistant|office\s+manager)\b/iu;

const engineeringDept =
  /\b(?:engineering|software|technology|tech|r&d|research\s+&\s+development|platform|infrastructure|data\s+&\s+ai|ai\s+&\s+ml)\b/iu;

const nonSweDept =
  /\b(?:sales|solutions|customer|support|marketing|finance|legal|people|human\s+resources|hr|talent|recruiting|design|facilities|operations)\b/iu;

const genericEngineer = /\b(?:engineer|developer|programmer|architect)\b/iu;

/** Whether a posting represents a software, infrastructure, security, data, or AI engineering role. */
export function isSoftwareRole(title: string, department = ''): boolean {
  const cleanTitle = title.trim();
  if (!cleanTitle) {
    return false;
  }
  const cleanDept = department.trim();
  if (explicitSoftwareTitle.test(cleanTitle)) {
    // Allow explicit software roles even in mixed departments like "Customer Engineering" if title says Software Engineer.
    return (
      /\bsoftware\b/iu.test(cleanTitle) ||
      !/\b(?:sales|account\s+executive|recruiter)\b/iu.test(cleanTitle)
    );
  }
  if (excludedTitle.test(cleanTitle)) {
    return false;
  }
  if (!genericEngineer.test(cleanTitle)) {
    return false;
  }
  if (cleanDept && nonSweDept.test(cleanDept) && !engineeringDept.test(cleanDept)) {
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
