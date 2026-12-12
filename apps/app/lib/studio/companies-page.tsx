import type { DiscoveryView } from '@features/studio/components/companies-filters';
import { CompaniesScreen } from '@features/studio/screens/companies-screen';

import {
  readBoardOpenings,
  searchBoardCompanies,
  searchBoardOpenings,
} from '@/lib/studio/read-board-openings';

export function CompaniesPage({ initialView }: { readonly initialView?: DiscoveryView }) {
  return (
    <CompaniesScreen
      initialView={initialView}
      readBoardOpenings={readBoardOpenings}
      searchBoardOpenings={searchBoardOpenings}
      searchBoardCompanies={searchBoardCompanies}
    />
  );
}
