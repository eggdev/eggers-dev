import { expect, test } from 'bun:test';

import * as Data from '@/src/proposals/testing/resume-workbench-data';
import * as S from '@/src/proposals/testing/resume-workbench-schema';
import * as Sources from '@/src/proposals/testing/resume-workbench-sources';
import * as Storage from '@/src/proposals/testing/resume-workbench-storage';

const address = (path: string) => new URL(path, 'https://proposal.example');

test('the citation for each sample resolves to the original project, fact and excerpt', () => {
  for (const role of Data.initialRoles) {
    const citations = [
      ...role.bullets.map((b) => Data.citationForBullet(role, b)),
      ...role.unusedFacts.map((f) => Data.citationForCandidate(role, f)),
    ];
    for (const source of citations) {
      const url = address(source.studioPath);
      const request = Sources.evidenceRequest(url.search);
      if (request?.kind !== 'bank') {
        throw new Error('Expected a bank citation');
      }
      expect(url.pathname).toBe(Sources.galleryPath);
      expect(request.factId).toBe(source.id);
      const project = Sources.singleProjectFixture(request);
      expect(project.employer).toBe(role.employer);
      expect(source.metaParts[0]).toBe(project.projectTitle);
      const index = project.facts.findIndex((f) => f.factId === request.factId);
      expect(project.facts[index]?.text).toBe(source.excerpt);
      if (source.id === 'fact-14') {
        expect(index).toBeGreaterThanOrEqual(Sources.initialFactCap);
      }
    }
  }
});

test('profile evidence round-trips a return token and line without exposing drafts', () => {
  expect(Sources.evidenceRequest('')).toBeNull();
  const source = Data.sampleHeader.summarySource.studioPath;
  const target = 'editor-summary-main';
  const href = Storage.withCitationReturnParams(source, 'a-phone', target);
  const req = Sources.evidenceRequest(address(href).search);
  if (req?.kind !== 'profile') {
    throw new Error('Expected a profile citation');
  }
  const back = address(Sources.buildGalleryReturnHref(req));
  expect(back.pathname).toBe(Sources.galleryPath);
  expect(back.searchParams.get('returnLine')).toBe(Data.summaryItemId);
  expect(req.returnToken).toMatch(/^r-[a-f0-9]{8}$/u);
  expect(back.searchParams.get('ret')).toBe(req.returnToken);
  expect([...back.searchParams.keys()]).toEqual(['ret', 'returnLine']);
  expect(back.href).not.toContain(target);
  expect(Storage.withCitationReturnParams(source, '', target)).toBe(source);
});

test('returning from evidence reopens the edited line or bank drawer and consumes focus only once', () => {
  const frameKey = 'a-editing';
  const base = S.initFrameModel({
    frameKey,
    direction: 'a',
    initialSelectedId: undefined,
    initialRefusedDraft: undefined,
  });
  const draftById = { 'lv-2': 'A private edit to the property report' };
  Storage.saveGalleryOpenStates({ a: true });
  Storage.saveFrameModel(frameKey, { ...base, draftById });
  Storage.rememberCitation({ frameKey, returnTarget: 'editor-lv-2' });
  expect(Storage.loadGalleryOpenStates({ a: false })).toEqual({ a: true });
  expect(Storage.loadFrameModel('a-phone', base)).toEqual(base);
  const restored = Storage.loadFrameModel(frameKey, base);
  expect(restored.draftById).toEqual(draftById);
  expect(restored.selectedItemId).toBe('lv-2');
  expect(restored.focusTarget).toBe('editor-lv-2');
  expect(Storage.loadFrameModel(frameKey, base).focusTarget).toBe('');

  Storage.rememberCitation({
    frameKey,
    returnTarget: 'cite-trigger-a-editing-a-cite-fact-37',
  });
  const bankRestored = Storage.loadFrameModel(frameKey, base);
  expect(bankRestored.openBankRoleId).toBe('lumen-vale');
  expect(bankRestored.focusTarget).toBe('cite-trigger-a-editing-a-cite-fact-37');
});
