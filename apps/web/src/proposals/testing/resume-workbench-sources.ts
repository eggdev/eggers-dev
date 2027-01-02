import * as Data from '@/src/proposals/testing/resume-workbench-data';

export const initialFactCap = 8;
export const galleryPath = '/gallery/proposal-resume-workbench';

export type EvidenceRequest =
  | {
      readonly kind: 'profile';
      readonly lineId: string;
      readonly returnToken: string;
    }
  | {
      readonly kind: 'bank';
      readonly projectId: string;
      readonly factId: string;
      readonly lineId: string;
      readonly returnToken: string;
    };

export function evidenceRequest(search: string): EvidenceRequest | null {
  const params = new URLSearchParams(search);
  const evidence = params.get('evidence');
  const lineId = params.get('line') ?? '';
  const returnToken = params.get('ret') ?? '';
  if (evidence === 'profile') {
    return { kind: 'profile', lineId, returnToken };
  }
  if (evidence === 'bank') {
    return {
      kind: 'bank',
      projectId: params.get('project') ?? '',
      factId: params.get('fact') ?? '',
      lineId,
      returnToken,
    };
  }
  return null;
}

export function buildGalleryReturnHref(req: EvidenceRequest): string {
  const params = new URLSearchParams();
  if (req.returnToken !== '') {
    params.set('ret', req.returnToken);
  }
  if (req.lineId !== '') {
    params.set('returnLine', req.lineId);
  }
  const qs = params.toString();
  return qs === '' ? galleryPath : `${galleryPath}?${qs}`;
}

type ProjectFactRow = {
  readonly factId: string;
  readonly factNumber: number;
  readonly text: string;
};

const earlierPermitFacts: ReadonlyArray<ProjectFactRow> = [
  {
    factId: 'fact-1',
    factNumber: 1,
    text: 'Ingested daily Oregon port authority fee CSV dumps with deterministic schema checks.',
  },
  {
    factId: 'fact-2',
    factNumber: 2,
    text: 'Normalized active, pending, and suspended marina permit statuses into one SQLite schema.',
  },
  {
    factId: 'fact-3',
    factNumber: 3,
    text: 'Built prefix and trigram FTS5 tokenizers over vessel names, registration numbers, and owner names.',
  },
  {
    factId: 'fact-4',
    factNumber: 4,
    text: 'Partitioned slip, storage, and mooring fees by harbor and month for 24-month trend sparklines.',
  },
  {
    factId: 'fact-5',
    factNumber: 5,
    text: 'Cached county and ZIP facets in memory-mapped SQLite views so filter counts update alongside search results.',
  },
  {
    factId: 'fact-6',
    factNumber: 6,
    text: 'Linked marina permit holders to vessel registrations across county boundary and suite-number variations.',
  },
  {
    factId: 'fact-7',
    factNumber: 7,
    text: 'Recorded per-release ingestion checksums so monthly port authority restatements diff cleanly before promotion.',
  },
  {
    factId: 'fact-9',
    factNumber: 9,
    text: 'Exposed read-only vessel detail endpoints returning 24 months of itemized dock fees in one round trip.',
  },
  {
    factId: 'fact-10',
    factNumber: 10,
    text: 'Added zero-downtime SQLite snapshot swaps on Cloudflare R2 + Worker edge caches after each monthly filing drop.',
  },
  {
    factId: 'fact-12',
    factNumber: 12,
    text: 'Verified sub-90ms p95 FTS5 query latency across cold and warm vessel searches in automated benchmarks.',
  },
  {
    factId: 'fact-13',
    factNumber: 13,
    text: 'Surfaced new-permit issue dates and expiration dates on vessel cards for harbor patrols.',
  },
];

export function singleProjectFixture(req: {
  readonly projectId: string;
  readonly factId: string;
}): {
  readonly employer: string;
  readonly dates: string;
  readonly projectTitle: string;
  readonly facts: ReadonlyArray<ProjectFactRow>;
} {
  for (const role of Data.initialRoles) {
    for (const b of role.bullets) {
      if (b.projectId === req.projectId || b.factId === req.factId) {
        const primary = { factId: b.factId, factNumber: b.factNumber, text: b.factText };
        const facts =
          b.projectId === 'port-permit-search' ? [...earlierPermitFacts, primary] : [primary];
        return { employer: role.employer, dates: role.dates, projectTitle: b.projectTitle, facts };
      }
    }
    for (const f of role.unusedFacts) {
      if (f.projectId === req.projectId || f.id === req.factId) {
        return {
          employer: role.employer,
          dates: role.dates,
          projectTitle: f.projectTitle,
          facts: [{ factId: f.id, factNumber: f.factNumber, text: f.text }],
        };
      }
    }
  }
  const fallbackRole = Data.initialRoles[0];
  return {
    employer: fallbackRole?.employer ?? 'Birch Signal',
    dates: fallbackRole?.dates ?? 'May 2023 – Present',
    projectTitle: 'Marina permit search',
    facts: [
      ...earlierPermitFacts,
      {
        factId: 'fact-14',
        factNumber: 14,
        text:
          fallbackRole?.bullets[0]?.factText ??
          'Birch Signal indexes 18,600+ Oregon marina permits and monthly mooring fees with SQLite FTS5 search under 90ms.',
      },
    ],
  };
}
