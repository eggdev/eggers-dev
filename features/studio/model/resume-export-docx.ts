import type { ResumeDocument } from '@repo/jobs/contract/resume-document';
import * as ResumeFormat from '@repo/jobs/contract/resume-format';
import { strToU8, zipSync } from 'fflate';

/**
 * The resume as a Word file with the same sections as the PDF: plain
 * paragraphs, headings in the Heading 1 style, and real list bullets from
 * one bullet numbering. It has no table, text box, header, footer or image,
 * which Greenhouse lists as what defeats its parser (its
 * unsuccessful-resume-parse page). fflate zips the parts; the parts are the
 * least WordprocessingML that Word, LibreOffice and the parsers read.
 */

const w = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const relationships = 'http://schemas.openxmlformats.org/package/2006/relationships';
const officeRelationships = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const xmlEntities: Readonly<globalThis.Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
};

/** Text safe inside XML: the four marks escaped, and characters XML forbids dropped. */
const xml = (text: string) =>
  text
    .replaceAll(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replaceAll(/[&<>"]/gu, (ch) => xmlEntities[ch] ?? ch);

type Paragraph = {
  readonly text: string;
  readonly style?: 'Title' | 'Heading1';
  readonly bold?: boolean;
  readonly bullet?: boolean;
  readonly before?: number;
};

/** One paragraph of the body. */
function paragraphXml({ text, style, bold, bullet, before }: Paragraph) {
  const properties = [
    style ? `<w:pStyle w:val="${style}"/>` : '',
    bullet ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : '',
    before ? `<w:spacing w:before="${String(before)}"/>` : '',
  ].join('');
  const run = `<w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
  return `<w:p>${properties ? `<w:pPr>${properties}</w:pPr>` : ''}${run}</w:p>`;
}

/** The paragraphs of the resume, in reading order. */
function paragraphsOf(document: ResumeDocument): ReadonlyArray<Paragraph> {
  const out: Paragraph[] = [];
  if (document.name) {
    out.push({ text: document.name, style: 'Title' });
  }
  if (document.contact.length > 0) {
    out.push({ text: document.contact.join(' | ') });
  }
  const heading = (text: string) => out.push({ text, style: 'Heading1' });
  const summaryLine = document.summary
    .map((text) => text.replaceAll(/\s+/gu, ' ').trim())
    .filter(Boolean)
    .join(' ');
  if (summaryLine) {
    heading(ResumeFormat.resumeHeadings.summary);
    out.push({ text: summaryLine });
  }
  if (document.experience.length > 0) {
    heading(ResumeFormat.resumeHeadings.experience);
    for (const [at, role] of document.experience.entries()) {
      out.push({ text: role.title, bold: true, before: at > 0 ? 160 : 0 });
      if (role.detail) {
        out.push({ text: role.detail });
      }
      out.push(...role.bullets.map((text) => ({ text, bullet: true })));
    }
  }
  if (document.projects.length > 0) {
    heading(ResumeFormat.resumeHeadings.projects);
    for (const [at, project] of document.projects.entries()) {
      out.push({ text: project.name, bold: true, before: at > 0 ? 160 : 0 });
      if (project.detail) {
        out.push({ text: project.detail });
      }
      out.push(...project.bullets.map((text) => ({ text, bullet: true })));
    }
  }
  if (document.education.length > 0) {
    heading(ResumeFormat.resumeHeadings.education);
    for (const [at, school] of document.education.entries()) {
      out.push({ text: school.school, bold: true, before: at > 0 ? 160 : 0 });
      if (school.detail) {
        out.push({ text: school.detail });
      }
    }
  }
  if (document.certifications.length > 0) {
    heading(ResumeFormat.resumeHeadings.certifications);
    out.push(...document.certifications.map((text) => ({ text })));
  }
  if (document.skills.length > 0) {
    heading(ResumeFormat.resumeHeadings.skills);
    out.push(...document.skills.map((group) => ({ text: ResumeFormat.skillLine(group) })));
  }
  return out;
}

const styles = `${header}<w:styles xmlns:w="${w}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="40" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:rPr><w:b/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:pBdr><w:bottom w:val="single" w:sz="4" w:space="1" w:color="999999"/></w:pBdr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="23"/><w:szCs w:val="23"/></w:rPr></w:style></w:styles>`;

const numbering = `${header}<w:numbering xmlns:w="${w}"><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="singleLevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="270"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;

const contentTypes = `${header}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`;

const packageRelationships = `${header}<Relationships xmlns="${relationships}"><Relationship Id="rId1" Type="${officeRelationships}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`;

const documentRelationships = `${header}<Relationships xmlns="${relationships}"><Relationship Id="rId1" Type="${officeRelationships}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${officeRelationships}/numbering" Target="numbering.xml"/></Relationships>`;

/** The document part: the paragraphs, then one US Letter section with margins of three quarters of an inch. */
const documentXml = (document: ResumeDocument) =>
  `${header}<w:document xmlns:w="${w}"><w:body>${paragraphsOf(document).map(paragraphXml).join('')}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`;

/** The core properties: the title and the author, which a file browser and some parsers show. */
const coreXml = (document: ResumeDocument) =>
  `${header}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(document.name ? `${document.name} – Resume` : 'Resume')}</dc:title><dc:creator>${xml(document.name)}</dc:creator></cp:coreProperties>`;

/** The resume as the bytes of a DOCX file. */
export function resumeDocx(document: ResumeDocument): Uint8Array {
  return zipSync(
    {
      '[Content_Types].xml': strToU8(contentTypes),
      '_rels/.rels': strToU8(packageRelationships),
      'word/document.xml': strToU8(documentXml(document)),
      'word/styles.xml': strToU8(styles),
      'word/numbering.xml': strToU8(numbering),
      'word/_rels/document.xml.rels': strToU8(documentRelationships),
      'docProps/core.xml': strToU8(coreXml(document)),
    },
    { mtime: new Date('2026-01-01T00:00:00Z') },
  );
}
