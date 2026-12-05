import { studioPaths } from '@features/studio/gate';
import { Redirect } from 'one';

export function CompaniesBookmark() {
  return <Redirect href={studioPaths.companies} />;
}
