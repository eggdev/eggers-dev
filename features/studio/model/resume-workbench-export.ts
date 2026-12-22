import * as ResumeDocument from '@repo/jobs/contract/resume-document';
import * as ResumeFormat from '@repo/jobs/contract/resume-format';
import { Effect } from 'effect';

export type ExportFormat = 'text' | 'pdf' | 'docx' | 'md' | 'clipboard';

const fileBuilders = {
  text: { mime: 'text/plain', build: ResumeDocument.resumeText },
  pdf: {
    mime: 'application/pdf',
    build: async (resume: ResumeDocument.ResumeDocument) => {
      const { resumePdf } = await import('@repo/jobs/contract/resume-pdf');
      return resumePdf(resume);
    },
  },
  docx: {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    build: async (resume: ResumeDocument.ResumeDocument) => {
      const { resumeDocx } = await import('@features/studio/model/resume-export-docx');
      return resumeDocx(resume);
    },
  },
  md: {
    mime: 'text/markdown',
    build: async (resume: ResumeDocument.ResumeDocument) => {
      const { resumeResumx } = await import('@features/studio/model/resume-export-resumx');
      return resumeResumx(resume);
    },
  },
};

async function saveFile(
  format: keyof typeof fileBuilders,
  resume: ResumeDocument.ResumeDocument,
  company: string,
) {
  const { mime, build } = fileBuilders[format];
  const content = await build(resume);
  const filename =
    format === 'text'
      ? ResumeFormat.resumeFileName(resume.name, company, 'md').replace(/\.md$/u, '.txt')
      : ResumeFormat.resumeFileName(resume.name, company, format);
  const parts = typeof content === 'string' ? [content] : [new Uint8Array(content)];
  const url = URL.createObjectURL(new Blob(parts, { type: mime }));
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    try {
      anchor.click();
    } finally {
      anchor.remove();
    }
  } finally {
    globalThis.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1000);
  }
  return filename;
}

export function exportResumeStatus(
  document: ResumeDocument.ResumeDocument,
  company: string,
  format: ExportFormat,
) {
  return Effect.tryPromise({
    try: async () => {
      if (format === 'clipboard') {
        await globalThis.navigator.clipboard.writeText(ResumeDocument.resumeText(document));
        return 'Resume copied.';
      }
      const filename = await saveFile(format, document, company);
      return `Saved ${filename}.`;
    },
    catch: () =>
      format === 'clipboard'
        ? 'The browser could not copy. Select the text and copy it.'
        : 'The browser could not download this resume.',
  }).pipe(
    Effect.match({
      onFailure: (status) => status,
      onSuccess: (status) => status,
    }),
  );
}
