import type { ResumeDocument } from '@repo/jobs/contract/resume-document';
import * as ResumeFormat from '@repo/jobs/contract/resume-format';

/**
 * The resume as a PDF of text, written from its structure: one column, the
 * standard Helvetica fonts, no image, table, header, footer or text box, and
 * a few kilobytes, far under the 2.5MB that Greenhouse can parse (its
 * unsuccessful-resume-parse page). The text goes into the page in reading
 * order, so a parser reads the headings and lines in the order they show.
 * Lever's test is that a cursor can select the text (its resume parsing
 * page), and this text can be selected.
 *
 * No library: a resume needs one column of text, and a PDF of text is a few
 * objects. The widths are Helvetica's and Helvetica-Bold's, from Adobe's Core
 * 14 font metrics, for the 224 codes of WinAnsiEncoding from 32.
 */

const widths = {
  regular: [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
    556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667,
    611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
    667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
    222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
    0, 556, 0, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 0, 611, 0, 0, 222, 222,
    333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 0, 500, 500, 278, 333, 556, 556, 556, 556,
    260, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 556, 537, 278, 333,
    333, 365, 556, 834, 834, 834, 611, 667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667,
    278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667,
    611, 556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278, 556, 556,
    556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500,
  ],
  bold: [
    278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
    556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667,
    611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
    667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556,
    278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
    0, 556, 0, 278, 556, 500, 1000, 556, 556, 333, 1000, 667, 333, 1000, 0, 611, 0, 0, 278, 278,
    500, 500, 350, 556, 1000, 333, 1000, 556, 333, 944, 0, 500, 556, 278, 333, 556, 556, 556, 556,
    280, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 611, 556, 278, 333,
    333, 365, 556, 834, 834, 834, 611, 722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667,
    278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667,
    611, 556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278, 611, 611,
    611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556,
  ],
} as const;
type Face = keyof typeof widths;

/** The WinAnsiEncoding code of each character outside Latin-1, such as "•" and "–". */
const winAnsi: Readonly<globalThis.Record<number, number>> = {
  '338': 140,
  '339': 156,
  '352': 138,
  '353': 154,
  '376': 159,
  '381': 142,
  '382': 158,
  '402': 131,
  '710': 136,
  '732': 152,
  '8211': 150,
  '8212': 151,
  '8216': 145,
  '8217': 146,
  '8218': 130,
  '8220': 147,
  '8221': 148,
  '8222': 132,
  '8224': 134,
  '8225': 135,
  '8226': 149,
  '8230': 133,
  '8240': 137,
  '8249': 139,
  '8250': 155,
  '8364': 128,
  '8482': 153,
};

/** Characters that WinAnsiEncoding lacks, as text it has. */
const plainer: Readonly<globalThis.Record<string, string>> = {
  '→': '->',
  '←': '<-',
  '≥': '>=',
  '≤': '<=',
  '−': '-',
  ' ': ' ',
};

/** The WinAnsiEncoding code of a character, or the code of "?" for one it lacks. */
function codeOf(char: string): number {
  const point = char.codePointAt(0) ?? 63;
  if ((point >= 32 && point <= 126) || (point >= 160 && point <= 255)) {
    return point;
  }
  return winAnsi[point] ?? 63;
}

/** Text as WinAnsi codes: tabs and new lines as spaces, and each mark it lacks replaced. */
const codesOf = (text: string) =>
  [...text.normalize('NFC').replaceAll(/\s/gu, ' ')]
    .flatMap((char) => [...(plainer[char] ?? char)])
    .map(codeOf);

/** The width of text in points, at a size. */
const widthOf = (codes: ReadonlyArray<number>, face: Face, size: number) =>
  (codes.reduce((sum, code) => sum + (widths[face][code - 32] ?? 500), 0) * size) / 1000;

/** The lines of a text that fit a width, broken at spaces, and inside a word only when it is wider than a line. */
function wrap(text: string, face: Face, size: number, width: number): ReadonlyArray<number[]> {
  const lines: number[][] = [];
  let line: number[] = [];
  for (const word of text.split(' ').filter(Boolean)) {
    let codes = codesOf(word);
    const joined = line.length > 0 ? [...line, 32, ...codes] : codes;
    if (widthOf(joined, face, size) <= width) {
      line = joined;
      continue;
    }
    if (line.length > 0) {
      lines.push(line);
    }
    while (widthOf(codes, face, size) > width && codes.length > 1) {
      let cut = codes.length - 1;
      while (cut > 1 && widthOf(codes.slice(0, cut), face, size) > width) {
        cut -= 1;
      }
      lines.push(codes.slice(0, cut));
      codes = codes.slice(cut);
    }
    line = codes;
  }
  if (line.length > 0) {
    lines.push(line);
  }
  return lines;
}

/** WinAnsi codes as a PDF string: a byte each, with the backslash and the brackets escaped. */
const pdfString = (codes: ReadonlyArray<number>) =>
  `(${codes
    .map((code) =>
      code === 40 || code === 41 || code === 92
        ? `\\${String.fromCodePoint(code)}`
        : String.fromCodePoint(code),
    )
    .join('')})`;

/** US Letter, in points. */
const page = { width: 612, height: 792 } as const;
const fontNames: Readonly<globalThis.Record<Face, string>> = { regular: 'F1', bold: 'F2' };

type Layout = {
  readonly margin: number;
  readonly nameSize: number;
  readonly nameLead: number;
  readonly contactSize: number;
  readonly contactLead: number;
  readonly headingSize: number;
  readonly headingLead: number;
  readonly headingBefore: number;
  readonly headingAfter: number;
  readonly ruleOffset: number;
  readonly itemTitleSize: number;
  readonly itemTitleLead: number;
  readonly itemGap: number;
  readonly bodySize: number;
  readonly bodyLead: number;
  readonly bulletIndent: number;
  readonly bulletX: number;
};

const spaciousLayout: Layout = {
  margin: 54,
  nameSize: 18,
  nameLead: 20,
  contactSize: 9.5,
  contactLead: 13,
  headingSize: 11.5,
  headingLead: 15,
  headingBefore: 10,
  headingAfter: 4,
  ruleOffset: 3,
  itemTitleSize: 10.5,
  itemTitleLead: 13.65,
  itemGap: 6,
  bodySize: 10,
  bodyLead: 13,
  bulletIndent: 14,
  bulletX: 3,
};

/**
 * Tighter ATS-safe US Letter densities (0.61 in and 0.5 in margins, 9.5pt and
 * 9pt body). A resume that nearly fits on one page steps down so it avoids a
 * sparse second-page spill; a genuinely multi-page resume keeps `spaciousLayout`.
 */
const compactLayouts: ReadonlyArray<Layout> = [
  {
    margin: 44,
    nameSize: 16.5,
    nameLead: 18.5,
    contactSize: 9,
    contactLead: 12,
    headingSize: 10.5,
    headingLead: 13.5,
    headingBefore: 8,
    headingAfter: 3,
    ruleOffset: 2.5,
    itemTitleSize: 10,
    itemTitleLead: 12.5,
    itemGap: 4.5,
    bodySize: 9.5,
    bodyLead: 11.8,
    bulletIndent: 13,
    bulletX: 3,
  },
  {
    margin: 36,
    nameSize: 15.5,
    nameLead: 17,
    contactSize: 8.5,
    contactLead: 10.5,
    headingSize: 10,
    headingLead: 12,
    headingBefore: 7,
    headingAfter: 2.5,
    ruleOffset: 2.5,
    itemTitleSize: 9.25,
    itemTitleLead: 11.4,
    itemGap: 4,
    bodySize: 9,
    bodyLead: 10.9,
    bulletIndent: 12,
    bulletX: 2.5,
  },
];

/** Renders the resume into page content streams at one layout density. */
function renderPages(document: ResumeDocument, layout: Layout): ReadonlyArray<string> {
  const pages: string[][] = [[]];
  const width = page.width - 2 * layout.margin;
  const maxHeight = page.height - 2 * layout.margin;
  const top = page.height - layout.margin;
  let y = top;
  const room = (height: number) => {
    const needed = Math.min(height, maxHeight);
    if (y < top && y - needed < layout.margin) {
      pages.push([]);
      y = top;
    }
  };
  const draw = (codes: ReadonlyArray<number>, face: Face, size: number, x: number) => {
    pages
      .at(-1)
      ?.push(
        `BT /${fontNames[face]} ${String(size)} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm ${pdfString(codes)} Tj ET`,
      );
  };
  const wrappedHeight = (text: string, face: Face, size: number, indent: number, lead: number) =>
    wrap(text, face, size, width - indent).length * lead;
  const bulletHeight = (text: string) =>
    wrappedHeight(text, 'regular', layout.bodySize, layout.bulletIndent, layout.bodyLead);
  const itemMinHeight = (title: string, detail: string, firstBullet?: string) =>
    wrappedHeight(title, 'bold', layout.itemTitleSize, 0, layout.itemTitleLead) +
    (detail ? wrappedHeight(detail, 'regular', layout.bodySize, 0, layout.bodyLead) : 0) +
    (firstBullet ? bulletHeight(firstBullet) : 0);
  const paragraph = (
    text: string,
    face: Face,
    size: number,
    indent = 0,
    lead = size === layout.bodySize ? layout.bodyLead : size * 1.3,
  ) => {
    for (const line of wrap(text, face, size, width - indent)) {
      room(lead);
      y -= lead;
      draw(line, face, size, layout.margin + indent);
    }
  };
  const bullet = (text: string) => {
    const lines = wrap(text, 'regular', layout.bodySize, width - layout.bulletIndent);
    for (const [at, line] of lines.entries()) {
      room(layout.bodyLead);
      y -= layout.bodyLead;
      if (at === 0) {
        draw([149], 'regular', layout.bodySize, layout.margin + layout.bulletX);
      }
      draw(line, 'regular', layout.bodySize, layout.margin + layout.bulletIndent);
    }
  };
  const paragraphs = (texts: ReadonlyArray<string>) => {
    for (const text of texts) {
      paragraph(text, 'regular', layout.bodySize, 0, layout.bodyLead);
    }
  };
  const heading = (text: string, keepWithHeight: number) => {
    const before = y < top ? layout.headingBefore : 0;
    const headHeight =
      wrappedHeight(text, 'bold', layout.headingSize, 0, layout.headingLead) + layout.headingAfter;
    room(before + headHeight + keepWithHeight);
    if (y < top) {
      y -= layout.headingBefore;
    }
    paragraph(text, 'bold', layout.headingSize, 0, layout.headingLead);
    pages
      .at(-1)
      ?.push(
        `0.6 G 0.5 w ${String(layout.margin)} ${(y - layout.ruleOffset).toFixed(2)} m ${String(page.width - layout.margin)} ${(y - layout.ruleOffset).toFixed(2)} l S`,
      );
    y -= layout.headingAfter;
  };
  type SectionItem = {
    readonly title: string;
    readonly detail: string;
    readonly bullets?: ReadonlyArray<string>;
  };
  const renderSectionItems = (sectionTitle: string, items: ReadonlyArray<SectionItem>) => {
    const first = items[0];
    if (!first) {
      return;
    }
    heading(sectionTitle, itemMinHeight(first.title, first.detail, first.bullets?.[0]));
    for (const [at, item] of items.entries()) {
      const gap = at > 0 && y < top ? layout.itemGap : 0;
      room(gap + itemMinHeight(item.title, item.detail, item.bullets?.[0]));
      if (at > 0 && y < top) {
        y -= layout.itemGap;
      }
      paragraph(item.title, 'bold', layout.itemTitleSize, 0, layout.itemTitleLead);
      if (item.detail) {
        paragraph(item.detail, 'regular', layout.bodySize, 0, layout.bodyLead);
      }
      for (const text of item.bullets ?? []) {
        bullet(text);
      }
    }
  };
  const renderParagraphSection = (sectionTitle: string, lines: ReadonlyArray<string>) => {
    const first = lines[0];
    if (!first) {
      return;
    }
    heading(sectionTitle, wrappedHeight(first, 'regular', layout.bodySize, 0, layout.bodyLead));
    paragraphs(lines);
  };
  paragraph(document.name, 'bold', layout.nameSize, 0, layout.nameLead);
  paragraph(document.contact.join('  |  '), 'regular', layout.contactSize, 0, layout.contactLead);
  const summaryLine = document.summary
    .map((text) => text.replaceAll(/\s+/gu, ' ').trim())
    .filter(Boolean)
    .join(' ');
  if (summaryLine) {
    heading(
      ResumeFormat.resumeHeadings.summary,
      Math.min(
        wrappedHeight(summaryLine, 'regular', layout.bodySize, 0, layout.bodyLead),
        layout.bodyLead * 2,
      ),
    );
    paragraph(summaryLine, 'regular', layout.bodySize, 0, layout.bodyLead);
  }
  renderSectionItems(ResumeFormat.resumeHeadings.experience, document.experience);
  renderSectionItems(
    ResumeFormat.resumeHeadings.projects,
    document.projects.map(({ name, detail, bullets }) => ({ title: name, detail, bullets })),
  );
  renderSectionItems(
    ResumeFormat.resumeHeadings.education,
    document.education.map(({ school, detail }) => ({ title: school, detail })),
  );
  renderParagraphSection(ResumeFormat.resumeHeadings.certifications, document.certifications);
  renderParagraphSection(
    ResumeFormat.resumeHeadings.skills,
    document.skills.map(ResumeFormat.skillLine),
  );
  return pages.map((lines) => lines.join('\n'));
}

/**
 * The pages of the resume as content streams, written from the top down.
 * Prefers the most spacious layout that fits on one page; a genuinely
 * multi-page resume keeps the default spacious layout.
 */
function contentOf(document: ResumeDocument): ReadonlyArray<string> {
  const first = renderPages(document, spaciousLayout);
  if (first.length === 1) {
    return first;
  }
  for (const layout of compactLayouts) {
    const candidate = renderPages(document, layout);
    if (candidate.length === 1) {
      return candidate;
    }
  }
  return first;
}

/** Text for the information dictionary, as a PDF string. */
const infoString = (text: string) => pdfString(codesOf(text));

/** The resume as the bytes of a PDF file. */
export function resumePdf(document: ResumeDocument): Uint8Array {
  const streams = contentOf(document);
  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length;
  };
  const catalog = add('');
  const pages = add('');
  const regular = add(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
  );
  const bold = add(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
  );
  const info = add(
    `<< /Title ${infoString(document.name ? `${document.name} – Resume` : 'Resume')} /Author ${infoString(document.name)} /Producer (eggers.dev studio) >>`,
  );
  const kids = streams.map((stream) => {
    const content = add(`<< /Length ${String(stream.length)} >>\nstream\n${stream}\nendstream`);
    return add(
      `<< /Type /Page /Parent ${String(pages)} 0 R /MediaBox [0 0 ${String(page.width)} ${String(page.height)}] /Resources << /Font << /F1 ${String(regular)} 0 R /F2 ${String(bold)} 0 R >> >> /Contents ${String(content)} 0 R >>`,
    );
  });
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${String(pages)} 0 R /Lang (en-US) >>`;
  objects[pages - 1] =
    `<< /Type /Pages /Kids [${kids.map((kid) => `${String(kid)} 0 R`).join(' ')}] /Count ${String(kids.length)} >>`;
  let file = '%PDF-1.4\n%âãÏÓ\n';
  const offsets = objects.map((body, at) => {
    const offset = file.length;
    file += `${String(at + 1)} 0 obj\n${body}\nendobj\n`;
    return offset;
  });
  const xref = file.length;
  file += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n${offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`;
  file += `trailer\n<< /Size ${String(objects.length + 1)} /Root ${String(catalog)} 0 R /Info ${String(info)} 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
  return Uint8Array.from(file, (char) => char.codePointAt(0) ?? 63);
}
