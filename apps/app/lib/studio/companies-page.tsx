import { CompaniesScreen } from '@features/studio/screens/companies-screen';

import { readBoardOpenings } from '@/lib/studio/read-board-openings';

export function CompaniesPage() {
  return <CompaniesScreen readBoardOpenings={readBoardOpenings} />;
}
