import { resumeFileName } from '@repo/jobs/contract/resume-format';
import { resumePdf } from '@repo/jobs/contract/resume-pdf';

import { readPublicResume } from '@/lib/public-page/read-public';

async function pdfResponse(request: Request, includeBody: boolean) {
  const resume = await readPublicResume(request);
  if (resume === 'unavailable') {
    return new Response(null, {
      status: 503,
      headers: { 'retry-after': '30', 'cache-control': 'no-store' },
    });
  }
  if (resume === null) {
    return new Response(null, { status: 404, headers: { 'cache-control': 'no-store' } });
  }
  return new Response(includeBody ? new Uint8Array(resumePdf(resume)) : null, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `inline; filename="${resumeFileName(resume.name, '', 'pdf')}"`,
      'cache-control': 'private, no-cache',
      'x-content-type-options': 'nosniff',
    },
  });
}

export const GET = (request: Request) => pdfResponse(request, true);
export const HEAD = (request: Request) => pdfResponse(request, false);
