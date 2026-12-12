import { boardSummaryKeyOf } from '@repo/jobs/contract/board-summaries';
import { boardOf } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import { companiesOf } from '@repo/jobs/contract/companies';
import type { Company } from '@repo/jobs/contract/companies';
import companiesText from '@repo/jobs/contract/companies.txt';
import { companyMetadataMapOf } from '@repo/jobs/contract/company-metadata';
import type { CompanySizeBand } from '@repo/jobs/contract/company-metadata';
import companyMetadataText from '@repo/jobs/contract/company-metadata.txt';
import { Context } from 'effect';

/**
 * One supported ATS board from the checked-in company directory paired with
 * verified employer metadata (domain, size band, headquarters, sector).
 */
export type DirectoryBoard = {
  readonly key: string;
  readonly board: Board;
  readonly company: string;
  readonly domain: string;
  readonly sizeBand: CompanySizeBand;
  readonly headquarters: string;
  readonly sector: string;
};

function byKey(a: DirectoryBoard, b: DirectoryBoard) {
  if (a.key === b.key) {
    return 0;
  }
  return a.key < b.key ? -1 : 1;
}

/** Extracts a supported ATS `Board` from a checked-in directory `Company` row. */
export function supportedDirectoryBoardOf(company: Company): Board | undefined {
  if (company.status === 'board') {
    return {
      provider: company.provider,
      name: company.board,
      eu: false,
      postingId: '',
    };
  }
  if (company.status === 'other-ats') {
    const parsed = boardOf(company.url);
    return parsed ? { ...parsed, postingId: '' } : undefined;
  }
  return undefined;
}

/** Parses `companies.txt` and `company-metadata.txt` into deduplicated, sorted ATS directory boards. */
export function directoryBoardsOf(
  directoryText: string,
  metadataText: string,
): ReadonlyArray<DirectoryBoard> {
  const metadata = companyMetadataMapOf(metadataText);
  const seenKeys = new Set<string>();
  const items: Array<DirectoryBoard> = [];
  for (const company of companiesOf(directoryText)) {
    const board = supportedDirectoryBoardOf(company);
    if (!board) {
      continue;
    }
    const key = boardSummaryKeyOf(board);
    if (seenKeys.has(key)) {
      continue;
    }
    seenKeys.add(key);
    const domain = company.domain.trim().toLowerCase();
    const meta = domain ? metadata.get(domain) : undefined;
    items.push({
      key,
      board,
      company: company.name.trim() || board.name,
      domain,
      sizeBand: meta?.sizeBand ?? 'unknown',
      headquarters: meta?.headquarters ?? '',
      sector: meta?.sector ?? '',
    });
  }
  return items.toSorted(byKey);
}

/** Maps each `DirectoryBoard` by its `boardId` (`provider:board`). */
export function directoryMetaByBoardId(
  boards: ReadonlyArray<DirectoryBoard>,
): ReadonlyMap<string, DirectoryBoard> {
  return new Map(boards.map((entry) => [entry.key, entry]));
}

/** Supported directory boards parsed from checked-in company data. */
export const bundledDirectoryBoards: ReadonlyArray<DirectoryBoard> = directoryBoardsOf(
  companiesText,
  companyMetadataText,
);

/** Supported directory boards bundled with the server; tests may supply smaller sets. */
export const DirectoryBoards = Context.Reference<ReadonlyArray<DirectoryBoard>>(
  'jobs/DirectoryBoards',
  {
    defaultValue: () => bundledDirectoryBoards,
  },
);
