import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import * as Boards from '@repo/jobs/contract/boards';
import type { Board, Provider } from '@repo/jobs/contract/boards';
import * as Companies from '@repo/jobs/contract/companies';
import type { Company } from '@repo/jobs/contract/companies';
import companiesText from '@repo/jobs/contract/companies.txt';
import catalogText from '@repo/jobs/service/catalog.txt';
import * as DirectoryBoards from '@repo/jobs/service/directory-boards';
import { Context } from 'effect';

/**
 * The board catalog: companies whose public job boards on Greenhouse, Lever
 * or Ashby the studio reads once a day, past the companies the owner
 * watches. `catalog.txt` holds it, one board a line, with its source and
 * license at the top; `tools/job-catalog.ts` writes it. The Worker bundles
 * the text, as it bundles the migrations.
 */

/** One board of the catalog: its provider, its board name and the company name. */
export type CatalogEntry = readonly [provider: Provider, name: string, company: string];

/** One board of the catalog, as the read of the catalog takes it. */
export type CatalogBoard = {
  /** The key that orders the catalog and marks how far a day's read got. */
  readonly key: string;
  readonly board: Board;
  readonly company: string;
};

const providers: ReadonlyArray<Provider> = ['greenhouse', 'lever', 'ashby'];

/** The provider that a line names, or undefined. */
const providerOf = (text: string) => providers.find((provider) => provider === text);

/** Keys in the order of their code units, the order that the cursor of a day's read compares. */
function byKey(a: CatalogBoard, b: CatalogBoard) {
  if (a.key === b.key) {
    return 0;
  }
  return a.key < b.key ? -1 : 1;
}

/** The text of the file: `# ` lines of what it is, then one tab-separated board a line. */
export function catalogTextOf(notes: ReadonlyArray<string>, boards: ReadonlyArray<CatalogEntry>) {
  return `${[...notes.map((note) => `# ${note}`), ...boards.map((entry) => entry.join('\t'))].join('\n')}\n`;
}

/** The boards of the file, in the order of their keys. A line that is not a board is left out. */
export function catalogOf(text: string): ReadonlyArray<CatalogBoard> {
  const boards: CatalogBoard[] = [];
  for (const line of text.split('\n')) {
    const [first = '', name = '', company = ''] = line.split('\t');
    const provider = providerOf(first);
    if (line.startsWith('#') || !provider || name === '') {
      continue;
    }
    boards.push({
      key: `${provider}:${name.toLowerCase()}`,
      board: { provider, name, eu: false, postingId: '' },
      company: company.trim() || name,
    });
  }
  return boards.toSorted(byKey);
}

/**
 * Merges the base board catalog with directory companies that expose a supported ATS board,
 * deduplicating by canonical board identity (`boardUrlOf`) and provider/name key.
 */
function mergeCatalogWithDirectory(
  catalogBoards: ReadonlyArray<CatalogBoard>,
  directoryCompanies: ReadonlyArray<Company>,
): ReadonlyArray<CatalogBoard> {
  const seenUrls = new Set<string>();
  const seenKeys = new Set<string>();
  const merged: CatalogBoard[] = [];
  for (const item of catalogBoards) {
    const url = Boards.boardUrlOf(item.board).toLowerCase();
    if (seenUrls.has(url) || seenKeys.has(item.key)) {
      continue;
    }
    seenUrls.add(url);
    seenKeys.add(item.key);
    merged.push(item);
  }
  for (const company of directoryCompanies) {
    const board = DirectoryBoards.supportedDirectoryBoardOf(company);
    if (!board) {
      continue;
    }
    const key = BoardSummaries.boardSummaryKeyOf(board);
    const url = Boards.boardUrlOf(board).toLowerCase();
    if (seenUrls.has(url) || seenKeys.has(key)) {
      continue;
    }
    seenUrls.add(url);
    seenKeys.add(key);
    merged.push({ key, board, company: company.name.trim() || board.name });
  }
  return merged.toSorted(byKey);
}

let cachedCatalog: ReadonlyArray<CatalogBoard> | undefined;

/**
 * The catalog that the read uses. It is the bundled file plus supported directory boards;
 * a test gives its own invented boards.
 */
export const Catalog = Context.Reference<ReadonlyArray<CatalogBoard>>('jobs/Catalog', {
  defaultValue: () => {
    cachedCatalog ??= mergeCatalogWithDirectory(
      catalogOf(catalogText),
      Companies.companiesOf(companiesText),
    );
    return cachedCatalog;
  },
});
