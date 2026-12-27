import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import * as Companies from '@repo/jobs/contract/companies';
import type { Company } from '@repo/jobs/contract/companies';
import * as CompanyMetadata2 from '@repo/jobs/contract/company-metadata';
import type { CompanyMetadata } from '@repo/jobs/contract/company-metadata';
import * as CompanyMetadataSec from '@tools/company-metadata-sec';
import type { PartialMeta } from '@tools/company-metadata-sec';

/*
 * Enriches packages/jobs/contract/companies.txt with verified public company
 * metadata (headcount, size band, headquarters, sector) from Wikidata (CC0)
 * and SEC EDGAR (public domain). Unmatched fields stay empty/`unknown`.
 */

const companiesPath = 'packages/jobs/contract/companies.txt';
const outputPath = 'packages/jobs/contract/company-metadata.txt';
const wikidataEndpoint = 'https://query.wikidata.org/sparql';
const userAgent = 'EggersDevCatalog/1.0 (mailto:brendan@eggers.dev)';

function sparqlString(value: string): string {
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"@en`;
}

function candidateUrls(domain: string): string[] {
  return [
    `<https://${domain}>`,
    `<https://${domain}/>`,
    `<https://www.${domain}>`,
    `<https://www.${domain}/>`,
    `<http://${domain}>`,
    `<http://${domain}/>`,
    `<http://www.${domain}>`,
    `<http://www.${domain}/>`,
  ];
}

function bindingValue(row: Record<string, unknown>, key: string): string {
  const entry = row[key];
  if (typeof entry !== 'object' || entry === null) {
    return '';
  }
  const value = Reflect.get(entry, 'value');
  return typeof value === 'string' ? value : '';
}

function positiveIntOrNull(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const num = Math.trunc(Number(trimmed));
  return Number.isFinite(num) && num > 0 ? num : null;
}

function parsedWikidataMeta(row: Record<string, unknown>): PartialMeta {
  const employees = positiveIntOrNull(bindingValue(row, 'employees'));
  const yearNum = positiveIntOrNull(bindingValue(row, 'empDate').slice(0, 4));
  const year = employees && yearNum && yearNum > 1900 ? yearNum : null;
  const preferred = bindingValue(row, 'empRank').endsWith('PreferredRank');
  return {
    observations: employees ? [{ employees, year, preferred, source: 'wikidata' }] : [],
    headquarters: CompanyMetadataSec.cleanLabel(bindingValue(row, 'hqLabel')),
    sector: CompanyMetadataSec.cleanLabel(bindingValue(row, 'sectorLabel')),
  };
}

async function runSparql(query: string): Promise<Record<string, unknown>[]> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const body = new URLSearchParams({ query, format: 'json' });
    const response = await fetch(wikidataEndpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/sparql-results+json',
        'user-agent': userAgent,
      },
      body: body.toString(),
    });
    if (response.status === 429 || response.status >= 500) {
      await CompanyMetadataSec.sleep(1500 * (attempt + 1));
      continue;
    }
    if (!response.ok) {
      // Wikidata enrichment is optional. Keep the company without these fields.
      return [];
    }
    const parsed: unknown = await response.json();
    const results =
      typeof parsed === 'object' && parsed !== null ? Reflect.get(parsed, 'results') : null;
    const bindings =
      typeof results === 'object' && results !== null ? Reflect.get(results, 'bindings') : null;
    if (!Array.isArray(bindings)) {
      return [];
    }
    return bindings.filter(
      (entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null,
    );
  }
  return [];
}

async function enrichFromWikidataUrls(
  companies: ReadonlyArray<Company>,
  store: Map<string, PartialMeta>,
) {
  const domains = [...new Set(companies.map((c) => c.domain.toLowerCase()).filter(Boolean))];
  for (let i = 0; i < domains.length; i += 25) {
    const chunk = domains.slice(i, i + 25);
    const urls = chunk.flatMap(candidateUrls).join(' ');
    const query = `SELECT ?site ?employees ?empDate ?empRank ?hqLabel ?sectorLabel WHERE {
  VALUES ?site { ${urls} }
  ?item wdt:P856 ?site .
  OPTIONAL {
    ?item p:P1128 ?empStmt .
    ?empStmt ps:P1128 ?employees ;
             wikibase:rank ?empRank .
    FILTER(?empRank != wikibase:DeprecatedRank)
    FILTER NOT EXISTS { ?empStmt pq:P518|pq:P17|pq:P131|pq:P276|pq:P3005 ?empScope . }
    FILTER NOT EXISTS { ?empStmt prov:wasDerivedFrom/pr:P248 ?empRef . FILTER(?empRef IN (wd:Q109306571, wd:Q15851383, wd:Q112678091)) }
    OPTIONAL { ?empStmt pq:P585 ?empDate . }
  }
  OPTIONAL { ?item wdt:P159 ?hq . }
  OPTIONAL { ?item wdt:P452 ?sector . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en" . }
}`;
    for (const row of await runSparql(query)) {
      const domain = CompanyMetadataSec.hostOf(bindingValue(row, 'site'));
      if (chunk.includes(domain)) {
        CompanyMetadataSec.mergeCandidate(store, domain, parsedWikidataMeta(row));
      }
    }
    await CompanyMetadataSec.sleep(300);
  }
}

async function enrichFromWikidataLabels(
  companies: ReadonlyArray<Company>,
  store: Map<string, PartialMeta>,
) {
  const remaining = companies.filter((c) => {
    const existing = c.domain ? store.get(c.domain.toLowerCase()) : undefined;
    return (
      c.domain &&
      (!existing || CompanyMetadataSec.resolveHeadcount(existing.observations).employees === null)
    );
  });
  for (let i = 0; i < remaining.length; i += 35) {
    const chunk = remaining.slice(i, i + 35);
    const byName = new Map(chunk.map((c) => [c.name.trim().toLowerCase(), c.domain.toLowerCase()]));
    const labels = [...new Set(chunk.map((c) => c.name.trim()).filter(Boolean))]
      .map(sparqlString)
      .join(' ');
    const query = `SELECT ?name ?site ?employees ?empDate ?empRank ?hqLabel ?sectorLabel WHERE {
  VALUES ?name { ${labels} }
  ?item rdfs:label ?name .
  ?item wdt:P856 ?site .
  OPTIONAL {
    ?item p:P1128 ?empStmt .
    ?empStmt ps:P1128 ?employees ;
             wikibase:rank ?empRank .
    FILTER(?empRank != wikibase:DeprecatedRank)
    FILTER NOT EXISTS { ?empStmt pq:P518|pq:P17|pq:P131|pq:P276|pq:P3005 ?empScope . }
    FILTER NOT EXISTS { ?empStmt prov:wasDerivedFrom/pr:P248 ?empRef . FILTER(?empRef IN (wd:Q109306571, wd:Q15851383, wd:Q112678091)) }
    OPTIONAL { ?empStmt pq:P585 ?empDate . }
  }
  OPTIONAL { ?item wdt:P159 ?hq . }
  OPTIONAL { ?item wdt:P452 ?sector . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en" . }
}`;
    for (const row of await runSparql(query)) {
      const targetDomain = byName.get(bindingValue(row, 'name').trim().toLowerCase());
      const siteHost = CompanyMetadataSec.hostOf(bindingValue(row, 'site'));
      if (targetDomain && CompanyMetadataSec.sameOrgDomain(siteHost, targetDomain)) {
        CompanyMetadataSec.mergeCandidate(store, targetDomain, parsedWikidataMeta(row));
      }
    }
    await CompanyMetadataSec.sleep(300);
  }
}

async function main() {
  const root = process.cwd();
  const companies = Companies.companiesOf(readFileSync(path.join(root, companiesPath), 'utf-8'));
  const store = new Map<string, PartialMeta>();
  console.log(`Enriching ${companies.length} companies from Wikidata (URLs)...`);
  await enrichFromWikidataUrls(companies, store);
  console.log(
    `Wikidata URL pass: ${[...store.values()].filter((v) => CompanyMetadataSec.resolveHeadcount(v.observations).employees !== null).length} with headcount.`,
  );
  await enrichFromWikidataLabels(companies, store);
  console.log(
    `Wikidata label+domain pass: ${[...store.values()].filter((v) => CompanyMetadataSec.resolveHeadcount(v.observations).employees !== null).length} with headcount.`,
  );
  await CompanyMetadataSec.enrichFromSecEdgar(companies, store);
  const rows: CompanyMetadata[] = [...store.entries()]
    .map(([domain, meta]) => {
      const headcount = CompanyMetadataSec.resolveHeadcount(meta.observations);
      return {
        domain,
        sizeBand: CompanyMetadata2.sizeBandOf(headcount.employees),
        employees: headcount.employees,
        headquarters: meta.headquarters,
        sector: meta.sector,
        source: headcount.source,
        year: headcount.year,
      };
    })
    .filter((row) => row.employees !== null || row.headquarters !== '' || row.sector !== '')
    .toSorted((a, b) => a.domain.localeCompare(b.domain, 'en'));

  const withEmp = rows.filter((r) => r.employees !== null).length;
  console.log(`Final enriched domains: ${rows.length} (${withEmp} with verified headcount).`);
  const text = CompanyMetadata2.companyMetadataTextOf(
    [
      'Verified public employer metadata keyed by lowercase website domain.',
      'Columns: domain, sizeBand, employees, headquarters, sector, source, year (tab-separated).',
      'Sources: Wikidata (CC0, P856 website match + P1128/P159/P452) and SEC EDGAR (public domain, EntityNumberOfEmployees + SIC).',
      'tools/company-metadata.ts generates this file. Unknown fields stay empty.',
    ],
    rows,
  );
  writeFileSync(path.join(root, outputPath), text, 'utf-8');
}

await main();
