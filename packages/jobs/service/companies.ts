import type { Provider } from '@repo/jobs/contract/boards';

/**
 * The company list: tech companies with their website, their careers page
 * and their job board where one was found. `companies.txt` holds it, one
 * company a line, with its source and its rule at the top;
 * `tools/company-list.ts` writes it. Nothing reads it yet: the pull, the
 * catalog and the screens do not use it.
 */

/** The job boards of other providers, which the studio cannot read yet. Lever's EU host is one of them. */
export type OtherAts =
  | 'workday'
  | 'smartrecruiters'
  | 'workable'
  | 'rippling'
  | 'bamboohr'
  | 'recruitee'
  | 'teamtailor'
  | 'icims'
  | 'lever-eu';

/** One company of the list. `domain` and `careers` are '' when unknown. */
export type Company = {
  readonly name: string;
  readonly domain: string;
  /** The careers page on the company's own site, or the board it leads to. */
  readonly careers: string;
} & (
  | { readonly status: 'board'; readonly provider: Provider; readonly board: string }
  | { readonly status: 'other-ats'; readonly provider: OtherAts; readonly url: string }
  | { readonly status: 'careers-page' | 'not-found' }
);

const providers: ReadonlyArray<Provider> = ['greenhouse', 'lever', 'ashby'];

const otherProviders: ReadonlyArray<OtherAts> = [
  'workday',
  'smartrecruiters',
  'workable',
  'rippling',
  'bamboohr',
  'recruitee',
  'teamtailor',
  'icims',
  'lever-eu',
];

/** The columns of one company: name, domain, status, provider, board or URL, careers URL. */
function columnsOf(company: Company): Array<string> {
  const head = [company.name, company.domain, company.status];
  switch (company.status) {
    case 'board': {
      return [...head, company.provider, company.board, company.careers];
    }
    case 'other-ats': {
      return [...head, company.provider, company.url, company.careers];
    }
    default: {
      return [...head, '', '', company.careers];
    }
  }
}

/** The text of the file: `# ` lines of what it is, then one tab-separated company a line. */
export function companiesTextOf(notes: ReadonlyArray<string>, companies: ReadonlyArray<Company>) {
  return `${[...notes.map((note) => `# ${note}`), ...companies.map((company) => columnsOf(company).join('\t'))].join('\n')}\n`;
}

/** The company of one line, or undefined when the line is not one. */
function companyOfLine(line: string): Company | undefined {
  const [name = '', domain = '', status = '', provider = '', board = '', careers = ''] =
    line.split('\t');
  if (line.startsWith('#') || name.trim() === '') {
    return undefined;
  }
  const base = { name: name.trim(), domain, careers };
  if (status === 'board') {
    const known = providers.find((item) => item === provider);
    return known && board !== '' ? { ...base, status, provider: known, board } : undefined;
  }
  if (status === 'other-ats') {
    const known = otherProviders.find((item) => item === provider);
    return known && board !== '' ? { ...base, status, provider: known, url: board } : undefined;
  }
  if (status === 'careers-page' || status === 'not-found') {
    return { ...base, status };
  }
  return undefined;
}

/** The companies of the file, in its order. A line that is not a company is left out. */
export function companiesOf(text: string): ReadonlyArray<Company> {
  return text
    .split('\n')
    .map(companyOfLine)
    .filter((company): company is Company => company !== undefined);
}
