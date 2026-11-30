import type { Resume } from '@repo/jobs/contract/resume';
import { groundedLine } from '@repo/jobs/contract/resume-grounding';
import type { Profile } from '@repo/profile/contract/profile';

type Line = Resume['lines'][number];

/** The profile's contact lines, the resume header. The model never writes them. */
export function contactOf(profile: Profile | undefined): string {
  return [
    profile?.name,
    profile?.email,
    profile?.phone,
    profile?.place,
    ...(profile?.links.map((link) => link.url) ?? []),
  ]
    .filter(Boolean)
    .join('\n');
}

/** The lines that the current bank still supports. Only these show, copy or print. */
export function supportedLines(
  lines: ReadonlyArray<Line>,
  facts: ReadonlyMap<string, string>,
): ReadonlyArray<Line> {
  return lines.filter((line) => groundedLine(line, facts));
}

/** The plain text that Copy and Print export: the header, then each supported line by part. */
export function resumeText(
  profile: Profile | undefined,
  lines: ReadonlyArray<Line>,
  facts: ReadonlyMap<string, string>,
): string {
  return [
    contactOf(profile),
    ...supportedLines(lines, facts).map((line) => `${line.part}: ${line.text}`),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Browser print offers Save as PDF; textContent keeps bank text out of HTML. */
export function printResume(text: string): boolean {
  const popup = window.open('', '_blank');
  if (!popup) {
    return false;
  }
  popup.document.title = 'Resume';
  const pre = popup.document.createElement('pre');
  pre.textContent = text;
  pre.style.whiteSpace = 'pre-wrap';
  pre.style.font = '12pt Georgia, serif';
  pre.style.lineHeight = '1.5';
  pre.style.margin = '2rem';
  popup.document.body.append(pre);
  popup.addEventListener('afterprint', () => popup.close(), { once: true });
  popup.print();
  return true;
}
