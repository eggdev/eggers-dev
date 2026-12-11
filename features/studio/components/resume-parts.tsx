import { coverageOf, sameCompanyResumes } from '@features/studio/components/resume-coverage';
import type { CoverageItem, CoverageStatus } from '@features/studio/components/resume-coverage';
import { shareText } from '@features/studio/components/share-text';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import type { BankTree } from '@repo/bank/contract/tree';
import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import type { Resume } from '@repo/jobs/contract/resume';
import { resumeText } from '@repo/jobs/contract/resume-document';
import type { ResumeDocument } from '@repo/jobs/contract/resume-document';
import { resumeFileName, resumeHeadings } from '@repo/jobs/contract/resume-format';
import { useState } from 'react';
import { Platform, View } from 'react-native';

/** Saves bytes as a file through the browser's download. */
function download(bytes: Uint8Array, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Writes the resume as a PDF, a DOCX or Resumx Markdown and saves it. The
 * writers load on the first press, so the job screen loads none of them.
 */
async function saveFile(kind: 'pdf' | 'docx' | 'md', resume: ResumeDocument, company: string) {
  const name = resumeFileName(resume.name, company, kind);
  if (kind === 'pdf') {
    const { resumePdf } = await import('@repo/jobs/contract/resume-pdf');
    download(resumePdf(resume), name, 'application/pdf');
  } else if (kind === 'docx') {
    const { resumeDocx } = await import('@features/studio/components/resume-export-docx');
    download(
      resumeDocx(resume),
      name,
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
  } else {
    const { resumeResumx } = await import('@features/studio/components/resume-export-resumx');
    download(new TextEncoder().encode(resumeResumx(resume)), name, 'text/markdown;charset=utf-8');
  }
  return name;
}

/** The PDF, the DOCX, Resumx Markdown and Copy on the web; the share sheet on a phone. */
export function ResumeExport({
  document: resume,
  company,
}: {
  readonly document: ResumeDocument;
  readonly company: string;
}) {
  const [message, setMessage] = useState('');
  if (Platform.OS !== 'web') {
    return (
      <Button size="small" className="self-start" onPress={() => shareText(resumeText(resume))}>
        Share
      </Button>
    );
  }
  const save = async (kind: 'pdf' | 'docx' | 'md') => {
    setMessage(`Saved ${await saveFile(kind, resume, company)}.`);
  };
  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap gap-2">
        <Button size="small" onPress={() => save('pdf')}>
          Download PDF
        </Button>
        <Button size="small" onPress={() => save('docx')}>
          Download DOCX
        </Button>
        <Button size="small" variant="quiet" onPress={() => save('md')}>
          Download .md
        </Button>
        <Button
          size="small"
          variant="quiet"
          onPress={async () => {
            try {
              await navigator.clipboard.writeText(resumeText(resume));
              setMessage('Resume copied.');
            } catch {
              setMessage('The browser could not copy. Select the text and copy it.');
            }
          }}
        >
          Copy text
        </Button>
      </View>
      {message ? (
        <Text role="status" variant="caption">
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const statusWords: Readonly<Record<CoverageStatus, string>> = {
  found: 'Found',
  unclear: 'Unclear',
  missing: 'Missing',
};

/** One item of the coverage: its status, its words, and a fact to add or the honest gap. */
function CoverageRow({
  item,
  add,
}: {
  readonly item: CoverageItem;
  readonly add: (factId: string, text: string) => void;
}) {
  let note = '';
  if (item.status === 'unclear') {
    note = 'Only in Skills. A bullet that names it counts more.';
  } else if (item.kind === 'gap') {
    note = 'Your bank does not show this.';
  }
  return (
    <View role="listitem" className="gap-1 border-l-2 border-line pl-3">
      <Text variant="caption">
        <Text variant="caption" className="font-medium">
          {`${statusWords[item.status]}: `}
        </Text>
        {item.label}
      </Text>
      {note ? (
        <Text variant="caption" tone="muted">
          {note}
        </Text>
      ) : null}
      {item.offer ? (
        <View className="gap-1">
          <Text
            variant="caption"
            tone="muted"
          >{`F${String(item.offer.number)}: ${item.offer.text}`}</Text>
          <Button
            size="small"
            variant="quiet"
            className="self-start"
            onPress={() => {
              if (item.offer) {
                add(item.offer.factId, item.offer.text);
              }
            }}
          >
            {`Add a line from fact F${String(item.offer.number)}`}
          </Button>
        </View>
      ) : null}
    </View>
  );
}

/**
 * The posting's keywords against the resume, with the share of evidence
 * found. Adding a fact appends it as written, as one line.
 */
export function CoveragePanel({
  fit,
  sections,
  skills,
  tree,
  add,
}: {
  readonly fit: Fit;
  readonly sections: Parameters<typeof coverageOf>[1];
  readonly skills: Parameters<typeof coverageOf>[2];
  readonly tree: BankTree;
  readonly add: (factId: string, text: string) => void;
}) {
  const { items, score } = coverageOf(fit, sections, skills, tree);
  if (items.length === 0) {
    return null;
  }
  return (
    <View className="gap-3" aria-label="Keyword coverage">
      <Text variant="label">{`Keyword coverage: ${String(Math.round(score * 100))}%`}</Text>
      <Text variant="caption" tone="muted">
        What the posting asks for, as the fit rating found it. Found counts 1, unclear counts half,
        missing counts 0.
      </Text>
      <View role="list" aria-label="Keywords of the posting" className="gap-3">
        {items.map((item) => (
          <CoverageRow key={item.key} item={item} add={add} />
        ))}
      </View>
    </View>
  );
}

/** Says that a resume for another posting at the same company exists, with a link to it. */
export function SameCompanyNote({
  job,
  jobs,
  resumes,
}: {
  readonly job: Job;
  readonly jobs: ReadonlyArray<Job>;
  readonly resumes: ReadonlyArray<Resume>;
}) {
  const { Link } = useStudioRouter();
  const others = sameCompanyResumes(job, jobs, resumes);
  if (others.length === 0) {
    return null;
  }
  return (
    <View role="note" className="gap-2 border-l-2 border-line pl-3">
      <Text variant="caption">
        {`You already have a resume for ${others.length === 1 ? 'another posting' : `${String(others.length)} other postings`} at ${job.company.trim()}. Some large companies, such as Amazon and Meta, keep one resume per candidate across all their roles, so make sure the one you send covers each of them.`}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {others.map((other) => (
          <Link key={other.id} href={studioPaths.job(other.id)}>
            <Button size="small" variant="quiet">
              {other.title.trim() || 'Untitled job'}
            </Button>
          </Link>
        ))}
      </View>
    </View>
  );
}

/**
 * The schools and the certifications of the resume, as the bank holds them.
 * They name no fact and take no rewording, so they show as plain text.
 */
export function CredentialSections({ document }: { readonly document: ResumeDocument }) {
  return (
    <>
      {document.education.length > 0 ? (
        <View className="gap-3">
          <Text variant="label">{resumeHeadings.education}</Text>
          {document.education.map((school) => (
            <View key={`${school.school}|${school.detail}`}>
              <Text variant="caption" className="font-medium" selectable>
                {school.school}
              </Text>
              {school.detail ? (
                <Text variant="caption" tone="muted" selectable>
                  {school.detail}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
      {document.certifications.length > 0 ? (
        <View className="gap-2">
          <Text variant="label">{resumeHeadings.certifications}</Text>
          {document.certifications.map((line) => (
            <Text key={line} variant="caption" selectable>
              {line}
            </Text>
          ))}
        </View>
      ) : null}
    </>
  );
}
