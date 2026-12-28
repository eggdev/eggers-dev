import { expect, test } from 'bun:test';

import * as DirectoryBoards from '@repo/jobs/service/directory-boards';

test('canonicalizes Workday directory entries and reads their metadata once per board', () => {
  const directory = [
    'Willow\twillow.example\tother-ats\tworkday\thttps://willow.wd5.myworkdayjobs.com/External\t',
    'Alder\talder.example\tother-ats\tworkday\thttps://alder.wd12.myworkdayjobs.com/en-US/Careers\t',
    'Alder Alias\talder.example\tother-ats\tworkday\thttps://alder.wd12.myworkdayjobs.com/Careers/job/London/Engineer_R1\t',
    'Cedar\tcedar.example\tother-ats\ticims\thttps://careers-cedar.icims.com\t',
  ].join('\n');
  const metadata = 'alder.example\tenterprise\t4000\tLondon\tInsurance\t\t';

  expect(DirectoryBoards.directoryBoardsOf(directory, metadata)).toEqual([
    {
      key: 'workday:alder.wd12.careers',
      board: { provider: 'workday', name: 'alder.wd12.Careers', eu: false, postingId: '' },
      company: 'Alder',
      domain: 'alder.example',
      sizeBand: 'enterprise',
      headquarters: 'London',
      sector: 'Insurance',
    },
    {
      key: 'workday:willow.wd5.external',
      board: { provider: 'workday', name: 'willow.wd5.External', eu: false, postingId: '' },
      company: 'Willow',
      domain: 'willow.example',
      sizeBand: 'unknown',
      headquarters: '',
      sector: '',
    },
  ]);
});
