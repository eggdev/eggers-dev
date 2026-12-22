import { expect, test } from 'bun:test';

import * as Companies from '@repo/jobs/contract/companies';
import * as CompanyListParts from '@tools/company-list-parts';
import * as CompanySiteParts from '@tools/company-site-parts';

test('the sitemap gives each company page once, and no other page', () => {
  const sitemap = `<urlset>
    <url><loc>https://ranking.example/company/fernwick-maps</loc></url>
    <url><loc>https://ranking.example/company/fernwick-maps</loc></url>
    <url><loc>https://ranking.example/company/ottermile</loc></url>
    <url><loc>https://ranking.example/compare/fernwick-vs-ottermile</loc></url>
    <url><loc>https://ranking.example/</loc></url>
  </urlset>`;
  expect(CompanyListParts.companySlugsOf(sitemap)).toEqual(['fernwick-maps', 'ottermile']);
});

test('a company page gives only its name and website, from its JSON-LD or its heading', () => {
  const organization = JSON.stringify({
    '@type': 'Organization',
    name: 'Fernwick Maps',
    url: 'http://fernwick.example',
    description: 'A ranked company.',
    numberOfEmployees: { value: 300 },
  });
  const page = `<h1 class="cp-name">Wrong</h1><script type="application/ld+json">${organization}</script>`;
  expect(CompanyListParts.companyPageOf(page)).toEqual({
    name: 'Fernwick Maps',
    website: 'http://fernwick.example',
  });
  const plain =
    '<h1 class="cp-name">Otter &amp; Mile</h1><span class="cp-big">#11</span><dl><dt>Website</dt><dd><a href="https://ottermile.example" rel="noopener">ottermile.example</a></dd></dl>';
  expect(CompanyListParts.companyPageOf(plain)).toEqual({
    name: 'Otter & Mile',
    website: 'https://ottermile.example',
  });
  expect(CompanyListParts.companyPageOf('<p>nothing</p>')).toEqual({ name: '', website: '' });
});

test('a website gives its domain, and a domain the label that names the company', () => {
  expect(CompanyListParts.domainOf('http://www.Fernwick.example/about')).toBe('fernwick.example');
  expect(CompanyListParts.domainOf('ottermile.example')).toBe('ottermile.example');
  expect(CompanyListParts.domainOf('')).toBe('');
  expect(CompanyListParts.domainLabelOf('twosigma.com')).toBe('twosigma');
  expect(CompanyListParts.domainLabelOf('careers.google.com')).toBe('google');
  expect(CompanyListParts.domainLabelOf('deepmind.google')).toBe('deepmind');
  expect(CompanyListParts.domainLabelOf('fernwick.co.uk')).toBe('fernwick');
});

test('board guesses come from the slug, the name and the domain, each once', () => {
  expect(
    CompanyListParts.guessesOf({
      slug: 'fernwick-maps',
      name: 'Fernwick Maps, Inc.',
      domain: 'fernwickhq.example',
    }),
  ).toEqual(['fernwickmaps', 'fernwickhq', 'fernwick-maps']);
  expect(
    CompanyListParts.guessesOf({ slug: 'otter-and-mile', name: 'Otter & Mile', domain: '' }),
  ).toEqual(['otterandmile', 'otter-and-mile']);
});

test('a catalog match is the whole name, slug or domain label, not a longer or shorter name', () => {
  const catalog = [
    { candidate: { provider: 'greenhouse' as const, name: 'fernwick' }, company: 'Fernwick' },
    {
      candidate: { provider: 'ashby' as const, name: 'fernwick-securities' },
      company: 'Fernwick Securities',
    },
    { candidate: { provider: 'lever' as const, name: 'fw' }, company: 'Fernwick Maps' },
    {
      candidate: { provider: 'lever' as const, name: 'fernwickinsurance' },
      company: 'Fernwickinsurance',
    },
  ];
  expect(
    CompanyListParts.catalogMatchesOf(
      { slug: 'fernwick-securities', name: 'Fernwick Securities', domain: 'fwsec.example' },
      catalog,
    ),
  ).toEqual([{ provider: 'ashby', name: 'fernwick-securities' }]);
  expect(
    CompanyListParts.catalogMatchesOf(
      { slug: 'fernwick-maps', name: 'Fernwick Maps', domain: 'fernwick.example' },
      catalog,
    ),
  ).toEqual([
    { provider: 'greenhouse', name: 'fernwick' },
    { provider: 'lever', name: 'fw' },
  ]);
});

test('a board link of every provider is found, and a link that names no board is not', () => {
  expect(
    CompanySiteParts.foundBoardOf('https://boards.greenhouse.io/embed/job_board/js?for=fernwick'),
  ).toEqual({
    kind: 'board',
    candidate: { provider: 'greenhouse', name: 'fernwick' },
  });
  expect(CompanySiteParts.foundBoardOf('https://jobs.ashbyhq.com/Ottermile/abc')).toEqual({
    kind: 'board',
    candidate: { provider: 'ashby', name: 'Ottermile' },
  });
  const others: [string, string][] = [
    [
      'https://fernwick.wd5.myworkdayjobs.com/en-US/External/job/1',
      'https://fernwick.wd5.myworkdayjobs.com/en-US/External',
    ],
    ['https://jobs.smartrecruiters.com/Fernwick/123', 'https://jobs.smartrecruiters.com/Fernwick'],
    ['https://apply.workable.com/fernwick/j/1', 'https://apply.workable.com/fernwick'],
    ['https://ats.rippling.com/fernwick/jobs', 'https://ats.rippling.com/fernwick'],
    ['https://ats.rippling.com/en-GB/fernwick/jobs', 'https://ats.rippling.com/fernwick'],
    ['https://fernwick.bamboohr.com/careers/12', 'https://fernwick.bamboohr.com/careers'],
    ['https://fernwick.recruitee.com/o/role', 'https://fernwick.recruitee.com'],
    ['https://fernwick.teamtailor.com/jobs', 'https://fernwick.teamtailor.com'],
    ['https://careers-fernwick.icims.com/jobs/1', 'https://careers-fernwick.icims.com'],
    ['https://jobs.eu.lever.co/fernwick/1', 'https://jobs.eu.lever.co/fernwick'],
  ];
  for (const [link, url] of others) {
    expect(CompanySiteParts.foundBoardOf(link)).toMatchObject({ kind: 'other-ats', url });
  }
  expect(CompanySiteParts.foundBoardOf('https://www.workable.com/pricing')).toBeUndefined();
  expect(CompanySiteParts.foundBoardOf('https://www.bamboohr.com/careers')).toBeUndefined();
  expect(CompanySiteParts.foundBoardOf('https://scripts.teamtailor.com/x.js')).toBeUndefined();
  expect(CompanySiteParts.foundBoardOf('https://fernwick.example/careers')).toBeUndefined();
});

test('a page gives its boards, readable ones first, from links, scripts and escaped JSON', () => {
  const page = `
    <a href="https://apply.workable.com/fernwick/">Old board</a>
    <script>self.__next_f.push(["{\\"url\\":\\"https:\\/\\/jobs.lever.co\\/fernwick\\/1\\"}"])</script>
    <a href="https://jobs.lever.co/fernwick/2">Role</a>
    <a href="https://jobs.lever.co/partner/3">Partner</a>
    <a href="/about">About</a>`;
  expect(CompanySiteParts.boardsOnPage(page, 'https://fernwick.example/')).toEqual([
    { kind: 'board', candidate: { provider: 'lever', name: 'fernwick' } },
    { kind: 'board', candidate: { provider: 'lever', name: 'partner' } },
    { kind: 'other-ats', provider: 'workable', url: 'https://apply.workable.com/fernwick' },
  ]);
});

test('a home page gives its careers pages, best first, on the company own hosts only', () => {
  const home = `
    <a href="/about">About</a>
    <a href="/company/join-us">Join us</a>
    <a href="https://news.fernwick.example/news/fernwick-opens-a-plant-and-creates-jobs-in-ohio">Read the story</a>
    <a href="https://careers.fernwick.example/">Work here</a>
    <a href="/careers/">Careers</a>
    <a href="https://jobs.other.example/fernwick">Jobs</a>
    <a href="https://careers.fernwickmaps.example/">Careers</a>`;
  expect(
    CompanySiteParts.careersLinksOf(
      home,
      'https://www.fernwick.example/',
      'fernwick.example',
      new Set(['fernwickmaps']),
    ),
  ).toEqual([
    'https://www.fernwick.example/careers/',
    'https://careers.fernwick.example/',
    'https://careers.fernwickmaps.example/',
    'https://www.fernwick.example/company/join-us',
  ]);
});

test('an answer confirms a board only when it is the company board', () => {
  const fernwick = { slug: 'fernwick', name: 'Fernwick', domain: 'fernwick.example' };
  const greenhouse = { provider: 'greenhouse' as const, name: 'fernwick' };
  expect(
    CompanyListParts.confirms(fernwick, greenhouse, { jobs: [{ company_name: 'Fernwick, Inc.' }] }),
  ).toBe(true);
  expect(
    CompanyListParts.confirms(fernwick, greenhouse, {
      jobs: [{ company_name: 'Fernwick Insurance' }],
    }),
  ).toBe(false);
  expect(
    CompanyListParts.confirms(fernwick, greenhouse, {
      jobs: [{ company_name: 'FW', absolute_url: 'https://careers.fernwick.example/jobs/1' }],
    }),
  ).toBe(true);
  expect(CompanyListParts.confirms(fernwick, greenhouse, { jobs: [] })).toBe(false);

  const lever = { provider: 'lever' as const, name: 'fernwick' };
  expect(
    CompanyListParts.confirms(fernwick, lever, [{ descriptionPlain: 'At Fernwick we draw maps.' }]),
  ).toBe(true);
  expect(
    CompanyListParts.confirms(fernwick, lever, [
      { descriptionPlain: 'At Fernwickshire Council we mow.' },
    ]),
  ).toBe(false);
  expect(CompanyListParts.confirms(fernwick, lever, [])).toBe(false);
  // A board name that is only part of the name needs a posting on the company domain.
  expect(
    CompanyListParts.confirms(
      fernwick,
      { provider: 'ashby', name: 'fern' },
      { jobs: [{ descriptionPlain: 'Fernwick' }] },
    ),
  ).toBe(false);
  expect(
    CompanyListParts.confirms(
      fernwick,
      { provider: 'ashby', name: 'fern' },
      {
        jobs: [{ isListed: true, applyUrl: 'https://fernwick.example/apply' }],
      },
    ),
  ).toBe(true);
  expect(
    CompanyListParts.confirms(
      fernwick,
      { provider: 'ashby', name: 'fernwick' },
      {
        jobs: [{ isListed: false, descriptionPlain: 'Fernwick' }],
      },
    ),
  ).toBe(false);
});

test('each company becomes one line of the file, by what was found, and the file reads back', () => {
  const page = { name: 'Fernwick\tMaps', website: 'https://fernwick.example' };
  const board = CompanyListParts.companyOf(page, {
    careers: 'https://fernwick.example/careers',
    board: { candidate: { provider: 'ashby', name: 'Fernwick' }, origin: 'site' },
    otherAts: { provider: 'workable', url: 'https://apply.workable.com/fernwick' },
  });
  expect(board).toEqual({
    name: 'Fernwick Maps',
    domain: 'fernwick.example',
    careers: 'https://fernwick.example/careers',
    status: 'board',
    provider: 'ashby',
    board: 'Fernwick',
  });
  const companies = [
    board,
    CompanyListParts.companyOf(
      { name: 'Ottermile', website: 'ottermile.example' },
      {
        careers: '',
        otherAts: { provider: 'icims', url: 'https://careers-ottermile.icims.com' },
      },
    ),
    CompanyListParts.companyOf(
      { name: 'brambleway', website: '' },
      { careers: 'https://brambleway.example/jobs' },
    ),
    CompanyListParts.companyOf({ name: 'Mossgate', website: '' }, { careers: '' }),
  ];
  expect(companies.map((company) => company.status)).toEqual([
    'board',
    'other-ats',
    'careers-page',
    'not-found',
  ]);
  const file = CompanyListParts.companyFileOf('2026-12-05', companies);
  expect(file).toContain('# Source of the companies: ');
  expect(file).toContain('ranks, tiers, votes');
  expect(Companies.companiesOf(file).map((company) => company.name)).toEqual([
    'brambleway',
    'Fernwick Maps',
    'Mossgate',
    'Ottermile',
  ]);
  expect(CompanyListParts.countsOf(companies)).toEqual({
    board: 1,
    'board:ashby': 1,
    'other-ats': 1,
    'other-ats:icims': 1,
    'careers-page': 1,
    'not-found': 1,
  });
});

const lever = (name: string) => ({
  kind: 'board' as const,
  candidate: { provider: 'lever' as const, name },
});
const workable = (name: string) => ({
  kind: 'other-ats' as const,
  provider: 'workable' as const,
  url: `https://apply.workable.com/${name}`,
});

test('a board on the company own site is trusted when it holds the name or is the only one', () => {
  const fernwick = { slug: 'fernwick', name: 'Fernwick', domain: 'fernwick.example' };
  expect(CompanyListParts.relates(fernwick, 'fernwickus')).toBe(true);
  expect(
    CompanyListParts.relates(fernwick, 'https://fernwick.wd1.myworkdayjobs.com/External'),
  ).toBe(true);
  expect(CompanyListParts.relates(fernwick, 'ottermile')).toBe(false);
  expect(CompanySiteParts.siteBoardsOf(fernwick, [lever('fw')])).toEqual({
    readable: [{ candidate: { provider: 'lever', name: 'fw' }, trusted: true }],
  });
  // A vendor's home page that links its customers' boards trusts only its own.
  expect(
    CompanySiteParts.siteBoardsOf(fernwick, [
      lever('ottermile'),
      lever('fernwick'),
      workable('ottermile'),
      workable('brambleway'),
    ]),
  ).toEqual({
    readable: [
      { candidate: { provider: 'lever', name: 'fernwick' }, trusted: true },
      { candidate: { provider: 'lever', name: 'ottermile' }, trusted: false },
    ],
  });
  expect(
    CompanySiteParts.siteBoardsOf(fernwick, [workable('fernwick-maps'), workable('ottermile')])
      .otherAts,
  ).toEqual({
    provider: 'workable',
    url: 'https://apply.workable.com/fernwick-maps',
  });
});

const careersPage = (url: string, title: string) => ({ url, html: `<title>${title}</title>` });

test('a careers page is told from a home page that answers every path', () => {
  expect(
    CompanySiteParts.looksLikeCareers(careersPage('https://fernwick.example/careers', 'Fernwick')),
  ).toBe(true);
  expect(
    CompanySiteParts.looksLikeCareers(
      careersPage('https://fernwick.example/about/team', 'Join Fernwick'),
    ),
  ).toBe(true);
  expect(
    CompanySiteParts.looksLikeCareers(careersPage('https://jobs.fernwick.example/', 'Fernwick')),
  ).toBe(true);
  expect(CompanySiteParts.looksLikeCareers(careersPage('https://jobs.lever.co/fernwick', ''))).toBe(
    true,
  );
  expect(
    CompanySiteParts.looksLikeCareers(careersPage('https://fernwick.example/', 'Fernwick careers')),
  ).toBe(false);
  expect(
    CompanySiteParts.looksLikeCareers(careersPage('https://fernwick.example/pricing', 'Pricing')),
  ).toBe(false);
});
