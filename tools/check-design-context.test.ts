import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import * as CheckDesignContext from '@tools/check-design-context';

function fixture() {
  const root = mkdtempSync(path.join(tmpdir(), 'design-context-check-'));
  return {
    root,
    write(file: string, content: string) {
      mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
      writeFileSync(path.join(root, file), content);
    },
    [Symbol.dispose]() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

const validGenome = CheckDesignContext.genomeSections
  .map((section) => `## ${section}\n\nContent.\n`)
  .join('\n');

const validArchetypes = [
  '# Spatial archetypes',
  '| `triage-stream` | 22% / 18% |',
  '| `focus-surface` | 16% / 14% |',
  '| `live-instrument` | 20% / 16% |',
  '| `direct-canvas` | 14% / 12% |',
  '| `headerless-conversation` | 12% / 14% |',
  '| `focused-flow` | 12% / 12% |',
].join('\n');

const validTaste = [
  '---',
  'id: T-001',
  'title: Context over chrome',
  'surfaces: [collection]',
  'archetypes: [triage-stream]',
  'platforms: [web, native]',
  'status: active',
  'source: docs/design/proposals/notes-list.md',
  'date: 2026-12-21',
  '---',
  '## Before',
  'Bad.',
  '## After',
  'Good.',
  '## Principle',
  'Rule.',
].join('\n');

const validSpecimen = [
  'id: sheet-dismissal',
  'title: Sheet dismissal',
  'surfaces: [sheet]',
  'archetypes: [triage-stream]',
  'spring: sheet',
  'returnSpring: gestureReturn',
  'haptics:',
  '  dismiss: selection',
  'gesture:',
  '  interruptible: true',
].join('\n');

test('checkDesignContext passes a complete, valid design-context tree', () => {
  using files = fixture();
  files.write('docs/design/genome.md', validGenome);
  files.write('docs/design/archetypes.md', validArchetypes);
  files.write('docs/design/taste/001-context.md', validTaste);
  files.write('docs/design/specimens/sheet-dismissal.yaml', validSpecimen);
  files.write(
    'packages/notes/contract/presentation.ts',
    "export const notePresentation = presentation(noteRecord, { archetype: 'triage-stream', specimen: 'sheet-dismissal' });",
  );
  expect(CheckDesignContext.checkDesignContext(files.root)).toEqual([]);
});

test('checkDesignContext flags genome gaps, duplicate taste IDs, invalid springs, and missing specimens', () => {
  using files = fixture();
  files.write('docs/design/genome.md', '## Visual thesis\n\n<!-- kickoff: fill -->\n');
  files.write('docs/design/archetypes.md', '| `triage-stream` | missing |\n');
  files.write('docs/design/taste/001-a.md', validTaste);
  files.write('docs/design/taste/002-b.md', validTaste.replace('## Principle', '## Note'));
  files.write(
    'docs/design/specimens/bad.yaml',
    [
      'id: bad',
      'title: Bad',
      'surfaces: [sheet]',
      'archetypes: [unknown-arch]',
      'spring: bouncyZoom',
      'haptics:',
      '  tap: rumble',
      'gesture:',
      '  interruptible: yes-maybe',
    ].join('\n'),
  );
  files.write(
    'packages/notes/contract/presentation.ts',
    "export const notePresentation = presentation(noteRecord, { archetype: 'triage-stream', specimen: 'ghost-specimen' });",
  );

  const ids = new Set(CheckDesignContext.checkDesignContext(files.root).map((item) => item.id));
  expect(ids).toContain('check-design-context/genome-missing-section');
  expect(ids).toContain('check-design-context/genome-kickoff-slot');
  expect(ids).toContain('check-design-context/archetype-missing-budget');
  expect(ids).toContain('check-design-context/archetype-missing');
  expect(ids).toContain('check-design-context/taste-duplicate-id');
  expect(ids).toContain('check-design-context/taste-missing-section');
  expect(ids).toContain('check-design-context/specimen-invalid-archetype');
  expect(ids).toContain('check-design-context/specimen-unknown-spring');
  expect(ids).toContain('check-design-context/specimen-unknown-haptic');
  expect(ids).toContain('check-design-context/specimen-missing-interruptible');
  expect(ids).toContain('check-design-context/presentation-unknown-specimen');
});

test('checkDesignContext ignores absent optional folders in minimal repos', () => {
  using files = fixture();
  expect(CheckDesignContext.checkDesignContext(files.root)).toEqual([]);
});

test('checkDesignContext validates every presentation declaration in a file', () => {
  using files = fixture();
  files.write('docs/design/genome.md', validGenome);
  files.write('docs/design/archetypes.md', validArchetypes);
  files.write('docs/design/specimens/sheet-dismissal.yaml', validSpecimen);
  files.write(
    'packages/notes/contract/presentation.ts',
    [
      "export const first = presentation(a, { archetype: 'triage-stream', specimen: 'sheet-dismissal' });",
      "export const second = presentation(b, { archetype: 'bad-archetype', specimen: 'missing-specimen' });",
    ].join('\n'),
  );
  const findings = CheckDesignContext.checkDesignContext(files.root);
  const ids = new Set(findings.map((item) => item.id));
  expect(ids).toContain('check-design-context/presentation-invalid-archetype');
  expect(ids).toContain('check-design-context/presentation-unknown-specimen');
});
