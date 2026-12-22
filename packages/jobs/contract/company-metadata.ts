/**
 * Verified public metadata for directory employers (headcount size band,
 * employee count, headquarters, sector, and public source provenance).
 * `tools/company-metadata.ts` populates `company-metadata.txt` from Wikidata
 * (CC0) and SEC EDGAR (public domain) without inventing values.
 */

export const sizeBands = ['startup', 'growth', 'midsize', 'enterprise', 'unknown'] as const;
export type CompanySizeBand = (typeof sizeBands)[number];

export const sizeBandLabels: globalThis.Record<CompanySizeBand, string> = {
  startup: 'Startup (<100)',
  growth: 'Growth (100–499)',
  midsize: 'Mid-size (500–1,999)',
  enterprise: 'Enterprise (2k+)',
  unknown: 'Size unknown',
};

export const sizeBandShortLabels: globalThis.Record<CompanySizeBand, string> = {
  startup: 'Startup',
  growth: 'Growth',
  midsize: 'Mid-size',
  enterprise: 'Enterprise',
  unknown: 'Unknown',
};

export type CompanyMetadata = {
  readonly domain: string;
  readonly sizeBand: CompanySizeBand;
  readonly employees: number | null;
  readonly headquarters: string;
  readonly sector: string;
  readonly source: string;
  readonly year: number | null;
};

/** Classifies a verified positive employee count into one size band. */
export function sizeBandOf(employees?: number | null): CompanySizeBand {
  if (typeof employees !== 'number' || !Number.isFinite(employees) || employees <= 0) {
    return 'unknown';
  }
  if (employees < 100) {
    return 'startup';
  }
  if (employees < 500) {
    return 'growth';
  }
  if (employees < 2000) {
    return 'midsize';
  }
  return 'enterprise';
}

const cleanCell = (value: string) => value.replaceAll(/[\t\r\n]+/gu, ' ').trim();

function intOrNull(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const parsed = Math.trunc(Number(trimmed));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/** Formats notes and metadata rows as a tab-separated file. */
export function companyMetadataTextOf(
  notes: ReadonlyArray<string>,
  rows: ReadonlyArray<CompanyMetadata>,
): string {
  const lines = rows.map((row) =>
    [
      cleanCell(row.domain).toLowerCase(),
      row.sizeBand,
      row.employees === null ? '' : String(Math.round(row.employees)),
      cleanCell(row.headquarters),
      cleanCell(row.sector),
      cleanCell(row.source),
      row.year === null ? '' : String(row.year),
    ].join('\t'),
  );
  return `${[...notes.map((note) => `# ${note}`), ...lines].join('\n')}\n`;
}

function rowOfLine(line: string): CompanyMetadata | undefined {
  if (line.startsWith('#') || line.trim() === '') {
    return undefined;
  }
  const [
    domain = '',
    band = '',
    employeesRaw = '',
    hq = '',
    sector = '',
    source = '',
    yearRaw = '',
  ] = line.split('\t');
  const cleanDomain = domain.trim().toLowerCase();
  if (!cleanDomain) {
    return undefined;
  }
  const employees = intOrNull(employeesRaw);
  const knownBand = sizeBands.find((entry) => entry === band.trim()) ?? sizeBandOf(employees);
  const year = intOrNull(yearRaw);
  return {
    domain: cleanDomain,
    sizeBand: knownBand,
    employees,
    headquarters: hq.trim(),
    sector: sector.trim(),
    source: source.trim(),
    year,
  };
}

/** Parses `company-metadata.txt` into a map keyed by lowercase employer domain. */
export function companyMetadataMapOf(text: string): ReadonlyMap<string, CompanyMetadata> {
  const map = new Map<string, CompanyMetadata>();
  for (const line of text.split('\n')) {
    const row = rowOfLine(line);
    if (row && !map.has(row.domain)) {
      map.set(row.domain, row);
    }
  }
  return map;
}
