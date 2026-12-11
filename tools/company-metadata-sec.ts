import type { Company } from '@repo/jobs/contract/companies';

export type PartialMeta = {
  employees: number | null;
  year: number | null;
  headquarters: string;
  sector: string;
  source: string;
};

const secTickersUrl = 'https://www.sec.gov/files/company_tickers.json';
const userAgent = 'EggersDevCatalog/1.0 (mailto:brendan@eggers.dev)';

const legalSuffixes = new Set([
  'inc',
  'incorporated',
  'corp',
  'corporation',
  'co',
  'company',
  'llc',
  'ltd',
  'limited',
  'plc',
  'sa',
  'ag',
  'gmbh',
  'nv',
  'se',
  'holdings',
  'group',
  'the',
]);

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export function hostOf(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./u, '');
  } catch {
    return '';
  }
}

export function sameOrgDomain(candidateHost: string, companyDomain: string): boolean {
  if (!candidateHost || !companyDomain) {
    return false;
  }
  return candidateHost === companyDomain || candidateHost.endsWith(`.${companyDomain}`);
}

export function cleanLabel(text: string): string {
  const trimmed = text.trim();
  if (!trimmed || /^Q\d+$/u.test(trimmed)) {
    return '';
  }
  return trimmed.slice(0, 60);
}

export function mergeCandidate(
  store: Map<string, PartialMeta>,
  domain: string,
  next: PartialMeta,
  preferNewerYear: boolean,
) {
  const prev = store.get(domain);
  if (!prev) {
    store.set(domain, next);
    return;
  }
  const nextYear = next.year ?? 0;
  const prevYear = prev.year ?? 0;
  const takeNextEmployees =
    next.employees !== null &&
    (prev.employees === null || (preferNewerYear ? nextYear >= prevYear : nextYear > prevYear));
  store.set(domain, {
    employees: takeNextEmployees ? next.employees : prev.employees,
    year: takeNextEmployees ? next.year : prev.year,
    headquarters: prev.headquarters || next.headquarters,
    sector: prev.sector || next.sector,
    source: takeNextEmployees ? next.source : prev.source || next.source,
  });
}

function normalizeName(value: string): string {
  return value
    .normalize('NFKD')
    .toLowerCase()
    .replaceAll('&', ' and ')
    .split(/[^a-z0-9]+/u)
    .filter((word) => word !== '' && !legalSuffixes.has(word))
    .join(' ');
}

type SecTicker = { readonly cik: string; readonly title: string };

async function secTickersByName(): Promise<ReadonlyMap<string, SecTicker | null>> {
  const response = await fetch(secTickersUrl, { headers: { 'user-agent': userAgent } });
  if (!response.ok) {
    return new Map();
  }
  const parsed: unknown = await response.json();
  if (typeof parsed !== 'object' || parsed === null) {
    return new Map();
  }
  const byName = new Map<string, SecTicker | null>();
  for (const entry of Object.values(parsed)) {
    if (typeof entry !== 'object' || entry === null) {
      continue;
    }
    const cikRaw = Reflect.get(entry, 'cik_str');
    const titleRaw = Reflect.get(entry, 'title');
    if (typeof cikRaw !== 'number' || typeof titleRaw !== 'string') {
      continue;
    }
    const norm = normalizeName(titleRaw);
    if (norm.length < 3) {
      continue;
    }
    const cik = String(cikRaw).padStart(10, '0');
    byName.set(norm, byName.has(norm) ? null : { cik, title: titleRaw });
  }
  return byName;
}

function yearOfFact(row: object): number {
  const fy = Reflect.get(row, 'fy');
  if (typeof fy === 'number' && Number.isFinite(fy)) {
    return fy;
  }
  const end = Reflect.get(row, 'end');
  return Math.trunc(Number(String(end ?? '').slice(0, 4)));
}

function employeeFactsArray(factsJson: unknown): Array<unknown> {
  if (typeof factsJson !== 'object' || factsJson === null) {
    return [];
  }
  const dei = Reflect.get(factsJson, 'facts');
  const ns = typeof dei === 'object' && dei !== null ? Reflect.get(dei, 'dei') : null;
  const metric =
    typeof ns === 'object' && ns !== null ? Reflect.get(ns, 'EntityNumberOfEmployees') : null;
  const units = typeof metric === 'object' && metric !== null ? Reflect.get(metric, 'units') : null;
  const rows = typeof units === 'object' && units !== null ? Reflect.get(units, 'employees') : null;
  return Array.isArray(rows) ? rows : [];
}

function latestSecEmployees(factsJson: unknown): { employees: number; year: number } | null {
  let best: { employees: number; year: number; end: string } | null = null;
  for (const row of employeeFactsArray(factsJson)) {
    if (typeof row !== 'object' || row === null) {
      continue;
    }
    const val = Reflect.get(row, 'val');
    if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) {
      continue;
    }
    const year = yearOfFact(row);
    if (!Number.isFinite(year) || year < 2015) {
      continue;
    }
    const end = Reflect.get(row, 'end');
    const endStr = typeof end === 'string' ? end : `${year}`;
    if (!best || endStr > best.end) {
      best = { employees: Math.round(val), year, end: endStr };
    }
  }
  return best ? { employees: best.employees, year: best.year } : null;
}

async function fetchSecCompany(
  cik: string,
  companyDomain: string,
  store: Map<string, PartialMeta>,
) {
  const [subRes, factsRes] = await Promise.all([
    fetch(`https://data.sec.gov/submissions/CIK${cik}.json`, {
      headers: { 'user-agent': userAgent },
    }).catch(() => null),
    fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, {
      headers: { 'user-agent': userAgent },
    }).catch(() => null),
  ]);
  const subJson: unknown = subRes?.ok ? await subRes.json().catch(() => null) : null;
  const sic =
    typeof subJson === 'object' && subJson !== null
      ? cleanLabel(String(Reflect.get(subJson, 'sicDescription') ?? ''))
      : '';
  const website =
    typeof subJson === 'object' && subJson !== null
      ? hostOf(String(Reflect.get(subJson, 'website') ?? ''))
      : '';
  if (website && !sameOrgDomain(website, companyDomain)) {
    return;
  }
  const factsJson: unknown = factsRes?.ok ? await factsRes.json().catch(() => null) : null;
  const emp = latestSecEmployees(factsJson);
  if (emp || sic) {
    mergeCandidate(
      store,
      companyDomain,
      {
        employees: emp?.employees ?? null,
        year: emp?.year ?? null,
        headquarters: '',
        sector: sic,
        source: emp ? 'sec-edgar' : '',
      },
      true,
    );
  }
}

export async function enrichFromSecEdgar(
  companies: ReadonlyArray<Company>,
  store: Map<string, PartialMeta>,
) {
  const tickers = await secTickersByName();
  if (tickers.size === 0) {
    return;
  }
  for (const company of companies) {
    const domain = company.domain.toLowerCase();
    const ticker = domain ? tickers.get(normalizeName(company.name)) : undefined;
    const existing = domain ? store.get(domain) : undefined;
    const fresh = Boolean(existing?.employees && (existing.year ?? 0) >= 2024 && existing.sector);
    if (!domain || !ticker || fresh) {
      continue;
    }
    await fetchSecCompany(ticker.cik, domain, store);
    await sleep(150);
  }
}
