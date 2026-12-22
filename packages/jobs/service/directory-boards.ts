import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import * as Boards from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import * as Companies from '@repo/jobs/contract/companies';
import type { Company } from '@repo/jobs/contract/companies';
import companiesText from '@repo/jobs/contract/companies.txt';
import * as CompanyMetadata from '@repo/jobs/contract/company-metadata';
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
    const parsed = Boards.boardOf(company.url);
    return parsed ? { ...parsed, postingId: '' } : undefined;
  }
  return undefined;
}

/** Parses `companies.txt` and `company-metadata.txt` into deduplicated, sorted ATS directory boards. */
export function directoryBoardsOf(
  directoryText: string,
  metadataText: string,
): ReadonlyArray<DirectoryBoard> {
  const metadata = CompanyMetadata.companyMetadataMapOf(metadataText);
  const seenKeys = new Set<string>();
  const items: DirectoryBoard[] = [];
  for (const company of Companies.companiesOf(directoryText)) {
    const board = supportedDirectoryBoardOf(company);
    if (!board) {
      continue;
    }
    const key = BoardSummaries.boardSummaryKeyOf(board);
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

let cachedDirectoryBoards: ReadonlyArray<DirectoryBoard> | undefined;

/** Supported directory boards parsed lazily once from checked-in company data. */
export function getBundledDirectoryBoards(): ReadonlyArray<DirectoryBoard> {
  cachedDirectoryBoards ??= directoryBoardsOf(companiesText, companyMetadataText);
  return cachedDirectoryBoards;
}

/** Supported directory boards bundled with the server; tests may supply smaller sets. */
export const DirectoryBoards = Context.Reference<ReadonlyArray<DirectoryBoard>>(
  'jobs/DirectoryBoards',
  {
    defaultValue: () => getBundledDirectoryBoards(),
  },
);
