import { afterBoot } from '@/lib/studio/after-boot';

export default afterBoot(() => import('@/lib/studio/companies-bookmark'), 'CompaniesBookmark');
