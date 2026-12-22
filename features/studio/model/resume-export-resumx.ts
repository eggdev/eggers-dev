import type { ResumeDocument } from '@repo/jobs/contract/resume-document';
import * as ResumeFormat from '@repo/jobs/contract/resume-format';
import type { ResumeContactItem } from '@repo/jobs/contract/resume-roles';

/**
 * The resume as Resumx Markdown (https://resumx.dev): YAML frontmatter with
 * auto-fit page target, `# Name`, auto-icon contact line, `### Title || Date`
 * inline columns, `_Subtitle_ || Location`, escaped verbatim bullets, and
 * definition lists for Skills. The file renders cleanly with `resumx <file>.md`.
 */

/**
 * Escapes owner prose so Resumx and Markdown render every character verbatim:
 * preserves inequalities (`> 95%`), template braces (`{{ var }}`), headings
 * (`# Issue`), definition colons and icons (`: System`, `:rocket:`), HTML
 * entities (`&copy;`), hyphen runs (`---`), inline columns (`||`), autolinks
 * (`ftp://`), emphasis marks, links, and raw HTML brackets.
 */
function escapeMd(value: string): string {
  const flat = value.trim().replaceAll(/\s+/gu, ' ');
  return flat
    .replaceAll(/([\\`*_[\]{}<>~^|:&])/gu, '\\$1')
    .replaceAll(/-{2,}/gu, (run) => [...run].map((ch) => `\\${ch}`).join(''))
    .replace(/^(?:#{1,6}(?=\s|$)|(?:\+|-)(?=\s)|={3,})/u, '\\$&')
    .replace(/^(\d+)([.)])(?=\s)/u, '$1\\$2');
}

/** Formats a Markdown link with safe label and destination escaping. */
const mdLink = (label: string, href: string) => {
  const safeHref = href.replaceAll(' ', '%20').replaceAll('(', '%28').replaceAll(')', '%29');
  return `[${escapeMd(label)}](${safeHref})`;
};

/** Formats one contact entry so Resumx renders auto-icons for mailto/tel/social links. */
function contactPart(item: ResumeContactItem): string {
  return item.href ? mdLink(item.label, item.href) : escapeMd(item.label);
}

/** Joins left and right columns with Resumx's `||` syntax when both are present. */
const columns = (left: string, right: string) => (right ? `${left} || ${right}` : left);

/** Renders a bullet list block, or none for a header-only work-history row. */
const bulletBlock = (items: ReadonlyArray<string>) =>
  items.map((item) => `- ${escapeMd(item)}`).join('\n');

/** Renders one Experience entry: `### Employer || Dates`, `_Title_ || Location`, bullets. */
function experienceEntry(role: ResumeDocument['experience'][number]): string {
  const employer = (role.employer ?? '').trim();
  const title = role.title.trim();
  const location = (role.location ?? '').trim();
  const dates = (role.dates ?? '').trim();
  const detail = role.detail.trim();
  const heading = employer || title;
  const lines = [`### ${columns(escapeMd(heading), escapeMd(dates))}`];
  let subRow = '';
  if (employer && title) {
    subRow = columns(`_${escapeMd(title)}_`, escapeMd(location));
  } else if (location) {
    subRow = escapeMd(location);
  } else if (!employer && !dates && detail) {
    subRow = `_${escapeMd(detail)}_`;
  }
  if (subRow) {
    lines.push('', subRow);
  }
  const list = bulletBlock(role.bullets);
  if (list) {
    lines.push('', list);
  }
  return lines.join('\n');
}

/** Renders one Projects entry: `### Name || Dates`, `_Part_ || [url](href)`, bullets. */
function projectEntry(project: ResumeDocument['projects'][number]): string {
  const dates = (project.dates ?? '').trim();
  const part = (project.part ?? '').trim();
  const url = (project.url ?? '').trim();
  const detail = project.detail.trim();
  let link = '';
  if (url) {
    link = project.href ? mdLink(url, project.href) : escapeMd(url);
  }
  const lines = [`### ${columns(escapeMd(project.name), escapeMd(dates))}`];
  const subLeft = part ? `_${escapeMd(part)}_` : '';
  let subRow = '';
  if (subLeft && link) {
    subRow = columns(subLeft, link);
  } else if (subLeft || link) {
    subRow = subLeft || link;
  } else if (!dates && detail) {
    subRow = `_${escapeMd(detail)}_`;
  }
  if (subRow) {
    lines.push('', subRow);
  }
  const list = bulletBlock(project.bullets);
  if (list) {
    lines.push('', list);
  }
  return lines.join('\n');
}

/** Renders one Education entry: `### School || Dates`, `_Degree_`. */
function educationEntry(school: ResumeDocument['education'][number]): string {
  const degree = (school.degree ?? '').trim();
  const dates = (school.dates ?? '').trim();
  const detail = school.detail.trim();
  const lines = [`### ${columns(escapeMd(school.school), escapeMd(dates))}`];
  const subtitle = degree || (dates ? '' : detail);
  if (subtitle) {
    lines.push('', `_${escapeMd(subtitle)}_`);
  }
  return lines.join('\n');
}

/** Renders one structured Certification entry: `### Name — Issuer || Year`. */
function certificationItemEntry(
  item: NonNullable<ResumeDocument['certificationItems']>[number],
): string {
  const head = [item.name, item.issuer].filter(Boolean).map(escapeMd).join(' — ');
  return head ? `### ${columns(head, escapeMd(item.year))}` : '';
}

/** Fallback for legacy callers passing flattened `"Name | Issuer | Year"` certification strings. */
function certificationEntry(cert: string): string {
  const parts = cert
    .split(' | ')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return '';
  }
  const last = parts.at(-1) ?? '';
  const hasDate = parts.length > 1 && /^\d{4}(?:\s*[–-]\s*(?:\d{4}|present))?$/iu.test(last);
  const head = (hasDate ? parts.slice(0, -1) : parts).map(escapeMd).join(' — ');
  return `### ${columns(head, hasDate ? escapeMd(last) : '')}`;
}

/**
 * Serializes a `ResumeDocument` into valid Resumx Markdown.
 * Every visible name, title, employer, date, bullet, and skill matches the
 * other exports verbatim (Hard Invariant 4).
 */
export function resumeResumx(document: ResumeDocument): string {
  const bulletCount =
    document.experience.reduce((sum, role) => sum + role.bullets.length, 0) +
    document.projects.reduce((sum, project) => sum + project.bullets.length, 0);
  const pages = bulletCount > 12 || document.experience.length > 5 ? 2 : 1;
  const blocks: string[] = [`---\npages: ${String(pages)}\n---`];

  const contactItems =
    document.contactItems ??
    document.contact.map((label): ResumeContactItem => ({ kind: 'place', label }));
  const contactLine = contactItems.map(contactPart).filter(Boolean).join(' | ');
  const header = [document.name ? `# ${escapeMd(document.name)}` : '', contactLine]
    .filter(Boolean)
    .join('\n\n');
  if (header) {
    blocks.push(header);
  }

  const summaryLine = document.summary.map(escapeMd).filter(Boolean).join(' ');
  if (summaryLine) {
    blocks.push(`## ${ResumeFormat.resumeHeadings.summary}\n\n${summaryLine}`);
  }
  if (document.experience.length > 0) {
    blocks.push(
      `## ${ResumeFormat.resumeHeadings.experience}\n\n${document.experience.map(experienceEntry).join('\n\n')}`,
    );
  }
  if (document.projects.length > 0) {
    blocks.push(
      `## ${ResumeFormat.resumeHeadings.projects}\n\n${document.projects.map(projectEntry).join('\n\n')}`,
    );
  }
  if (document.education.length > 0) {
    blocks.push(
      `## ${ResumeFormat.resumeHeadings.education}\n\n${document.education.map(educationEntry).join('\n\n')}`,
    );
  }
  const certs = (
    document.certificationItems
      ? document.certificationItems.map(certificationItemEntry)
      : document.certifications.map(certificationEntry)
  ).filter(Boolean);
  if (certs.length > 0) {
    blocks.push(`## ${ResumeFormat.resumeHeadings.certifications}\n\n${certs.join('\n\n')}`);
  }
  if (document.skills.length > 0) {
    const skillBlocks = document.skills.map(
      (group) => `${escapeMd(group.label)}\n: ${group.names.map(escapeMd).join(', ')}`,
    );
    blocks.push(`## ${ResumeFormat.resumeHeadings.skills}\n\n${skillBlocks.join('\n\n')}`);
  }

  return `${blocks.join('\n\n')}\n`;
}
