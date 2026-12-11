import { resumeHeadings } from '@features/studio/components/resume-export';
import type { ResumeDocument } from '@features/studio/components/resume-export';
import type { ResumeContactItem } from '@features/studio/components/resume-roles';

/**
 * The resume as Resumx Markdown (https://resumx.dev): YAML frontmatter with
 * auto-fit page target, `# Name`, auto-icon contact line, `### Title || Date`
 * inline columns, `_Subtitle_ || Location`, verbatim bullets, and definition
 * lists for Skills. The file renders cleanly with `resumx <file>.md`.
 */

/** Collapses line breaks and escapes Resumx's `||` column separator in prose. */
const inlineText = (value: string) =>
  value.trim().replaceAll(/\s+/gu, ' ').replaceAll('||', '\\||');

/** Escapes emphasis underscores inside an `_italic_` subtitle span. */
const italicText = (value: string) => inlineText(value).replaceAll('_', '\\_');

/** Formats a Markdown link with safe label and destination escaping. */
const mdLink = (label: string, href: string) => {
  const safeLabel = inlineText(label).replaceAll('[', '\\[').replaceAll(']', '\\]');
  const safeHref = href.replaceAll(' ', '%20').replaceAll('(', '%28').replaceAll(')', '%29');
  return `[${safeLabel}](${safeHref})`;
};

/** Formats one contact entry so Resumx renders auto-icons for mailto/tel/social links. */
function contactPart(item: ResumeContactItem): string {
  return item.href ? mdLink(item.label, item.href) : inlineText(item.label);
}

/** Joins left and right columns with Resumx's `||` syntax when both are present. */
const columns = (left: string, right: string) => (right ? `${left} || ${right}` : left);

/** Renders a bullet list block, or none for a header-only work-history row. */
const bulletBlock = (items: ReadonlyArray<string>) =>
  items.map((item) => `- ${inlineText(item)}`).join('\n');

/** Renders one Experience entry: `### Employer || Dates`, `_Title_ || Location`, bullets. */
function experienceEntry(role: ResumeDocument['experience'][number]): string {
  const employer = (role.employer ?? '').trim();
  const title = role.title.trim();
  const location = (role.location ?? '').trim();
  const dates = (role.dates ?? '').trim();
  const heading = employer || title;
  const lines = [`### ${columns(inlineText(heading), inlineText(dates))}`];
  const subtitle = employer && title ? `_${italicText(title)}_` : '';
  const subRow =
    subtitle && location
      ? columns(subtitle, inlineText(location))
      : subtitle || inlineText(location);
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
  let link = '';
  if (url) {
    link = project.href ? mdLink(url, project.href) : inlineText(url);
  }
  const lines = [`### ${columns(inlineText(project.name), inlineText(dates))}`];
  const subLeft = part ? `_${italicText(part)}_` : '';
  const subRow = subLeft && link ? columns(subLeft, link) : subLeft || link;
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
  const lines = [`### ${columns(inlineText(school.school), inlineText(dates))}`];
  if (degree) {
    lines.push('', `_${italicText(degree)}_`);
  }
  return lines.join('\n');
}

/** Renders one Certification entry (`Name | Issuer | Year` -> `### Name — Issuer || Year`). */
function certificationEntry(cert: string): string {
  const parts = cert
    .split(' | ')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return '';
  }
  const last = parts.at(-1) ?? '';
  const hasDate = parts.length > 1 && /^\d{4}\b/u.test(last);
  const head = (hasDate ? parts.slice(0, -1) : parts).map(inlineText).join(' — ');
  return `### ${columns(head, hasDate ? inlineText(last) : '')}`;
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
  const blocks: Array<string> = [`---\npages: ${String(pages)}\n---`];

  const contactItems =
    document.contactItems ??
    document.contact.map((label): ResumeContactItem => ({ kind: 'place', label }));
  const contactLine = contactItems.map(contactPart).filter(Boolean).join(' | ');
  const header = [document.name ? `# ${inlineText(document.name)}` : '', contactLine]
    .filter(Boolean)
    .join('\n\n');
  if (header) {
    blocks.push(header);
  }

  if (document.summary.length > 0) {
    blocks.push(`## ${resumeHeadings.summary}\n\n${document.summary.map(inlineText).join(' ')}`);
  }
  if (document.experience.length > 0) {
    blocks.push(
      `## ${resumeHeadings.experience}\n\n${document.experience.map(experienceEntry).join('\n\n')}`,
    );
  }
  if (document.projects.length > 0) {
    blocks.push(
      `## ${resumeHeadings.projects}\n\n${document.projects.map(projectEntry).join('\n\n')}`,
    );
  }
  if (document.education.length > 0) {
    blocks.push(
      `## ${resumeHeadings.education}\n\n${document.education.map(educationEntry).join('\n\n')}`,
    );
  }
  const certs = document.certifications.map(certificationEntry).filter(Boolean);
  if (certs.length > 0) {
    blocks.push(`## ${resumeHeadings.certifications}\n\n${certs.join('\n\n')}`);
  }
  if (document.skills.length > 0) {
    const skillBlocks = document.skills.map(
      (group) => `${inlineText(group.label)}\n: ${group.names.map(inlineText).join(', ')}`,
    );
    blocks.push(`## ${resumeHeadings.skills}\n\n${skillBlocks.join('\n\n')}`);
  }

  return `${blocks.join('\n\n')}\n`;
}
