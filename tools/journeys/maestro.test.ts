import { expect, test } from 'bun:test';
import path from 'node:path';

import {
  accessible,
  advance,
  button,
  field,
  fill,
  gone,
  heading,
  offline,
  onSecond,
  open,
  outcome,
  see,
  shot,
  submit,
  choose,
  tap,
  text,
  webOnly,
} from '@repo/journeys/testing/steps';
import type { JourneyData } from '@repo/journeys/types/steps';
import { toMaestro } from '@tools/journeys/maestro';

const journey = (steps: JourneyData['steps']): JourneyData => ({ title: 'a visitor', steps });

test('a journey compiles to a Maestro flow with one command per step', () => {
  const result = toMaestro(
    journey([
      open('/'),
      see(button('Open studio')),
      tap(button('Open studio')),
      see(heading('General', 1)),
      fill(field('New note'), 'Milk'),
      submit(field('New note')),
      gone(text('Empty')),
      offline(true),
      shot('home'),
    ]),
    'com.example',
  );
  expect(result.flow).toBe(
    [
      'appId: com.example',
      '---',
      '- launchApp:',
      '    clearState: true',
      '- extendedWaitUntil:',
      '    visible:',
      '      text: Open studio',
      '    timeout: 10000',
      '- tapOn:',
      '    text: Open studio',
      '- extendedWaitUntil:',
      '    visible:',
      '      text: General',
      '    timeout: 10000',
      '- tapOn:',
      '    text: New note',
      '- eraseText: 100',
      '- inputText: Milk',
      '- pressKey: Enter',
      '- assertNotVisible:',
      '    text: Empty',
      '- setAirplaneMode: enabled',
      '- takeScreenshot: home',
      '',
    ].join('\n'),
  );
  expect(result.outcomes).toEqual([]);
  expect(result.left).toEqual([]);
});

test('a choice of a select taps the choice by its words on a device', () => {
  const result = toMaestro(
    journey([choose(field('Stage'), 'Saved'), see(text('Saved'))]),
    'com.example',
  );
  expect(result.flow).toContain('- tapOn:\n    text: Saved');
});

test('each outcome counts the taps and submits since the one before it', () => {
  const result = toMaestro(
    journey([
      open('/'),
      tap(button('Sign up')),
      tap(button('Create account')),
      outcome('signed-up', { url: '/home', text: 'Welcome' }),
      tap(button('Verify email')),
      submit(field('Code')),
      outcome('email-verified', { text: 'Email verified' }),
      outcome('signed-out', { text: 'Signed out' }),
    ]),
    'com.example',
  );
  expect(result.outcomes).toEqual([
    { name: 'signed-up', clicks: 2 },
    { name: 'email-verified', clicks: 2 },
    { name: 'signed-out', clicks: 0 },
  ]);
  expect(result.flow).toContain(
    '- assertVisible:\n    text: Welcome\n    label: outcome signed-up',
  );
});

test('a web-only step is left out of the flow, and one sentence names it', () => {
  const result = toMaestro(
    journey([
      open('/'),
      webOnly(accessible('home'), 'axe reads a web page'),
      webOnly(onSecond(open('/')), 'a native run has one device'),
      tap(button('Open studio')),
      see(heading('General', 1)),
    ]),
    'com.example',
  );
  expect(result.flow.split('\n').filter((line) => line.startsWith('- tapOn'))).toHaveLength(1);
  expect(result.left).toEqual([
    'Step 2 (accessible) runs on web only: axe reads a web page.',
    'Step 3 (open) runs on web only: a native run has one device.',
  ]);
});

test('a web-only step with no reason does not compile', () => {
  const unexplained = { ...accessible('home'), only: 'web' as const };
  expect(() =>
    toMaestro(journey([open('/'), unexplained, see(button('Add'))]), 'com.example'),
  ).toThrow('Step 2 (accessible) is web only with no reason.');
});

test('a native flow with no check does not compile, since it would prove nothing', () => {
  expect(() => toMaestro(journey([open('/')]), 'com.example')).toThrow(
    'The native flow has no `see`, `gone` or `outcome` step',
  );
  expect(() =>
    toMaestro(
      journey([open('/'), webOnly(see(button('Add')), 'a native run has one device')]),
      'com.example',
    ),
  ).toThrow('The native flow has no `see`, `gone` or `outcome` step');
});

test('a step that opens a path uses the URL scheme of the app, and needs one', () => {
  const steps = journey([open('/studio'), see(heading('General', 1))]);
  expect(toMaestro(steps, 'com.example', { scheme: 'example' }).flow).toContain(
    'openLink: example://studio',
  );
  expect(() => toMaestro(steps, 'com.example')).toThrow(
    'Step 1 (open) opens /studio, and the app names no URL scheme.',
  );
});

test('a step with no native form and no webOnly mark fails the compile, and names the step', () => {
  expect(() => toMaestro(journey([open('/'), accessible('home')]), 'com.example')).toThrow(
    'Step 2 (accessible) has no native form. Mark it with webOnly(...) if the native flow does not need it.',
  );
  expect(() =>
    toMaestro(journey([open('/'), onSecond(tap(button('Add')))]), 'com.example'),
  ).toThrow('Step 2 (tap) runs on the second device, which has no native form.');
});

test('a native flow that ends on an act with no check after it does not compile', () => {
  // The check of the tap runs on web only, so the device would prove nothing about it.
  expect(() =>
    toMaestro(
      journey([
        open('/'),
        see(button('Add')),
        tap(button('Add')),
        webOnly(see(text('Added')), 'a native run has one device'),
      ]),
      'com.example',
    ),
  ).toThrow(
    'Step 3 (tap) is the last act of the native flow, and no `see`, `gone` or `outcome` follows it on the device.',
  );
});

test('a clock step has no native form, so it needs the web mark', () => {
  expect(() => toMaestro(journey([open('/'), advance(5000)]), 'com.example')).toThrow(
    'Step 2 (advance) has no native form.',
  );
  const marked = toMaestro(
    journey([open('/'), webOnly(advance(5000), 'the clock of the browser'), see(button('Add'))]),
    'com.example',
  );
  expect(marked.left).toHaveLength(1);
});

test('an outcome with a path and no text has no native form', () => {
  expect(() => toMaestro(journey([outcome('signed-up', { url: '/home' })]), 'com.example')).toThrow(
    'Step 1 (outcome) has no native form.',
  );
});

test('the first launch clears the state of the app, and each launch passes the arguments of the run', () => {
  const result = toMaestro(
    journey([open('/'), see(button('Open studio')), open('/'), see(button('Open studio'))]),
    'com.example',
    { arguments: { devOrganization: 'run-1' } },
  );
  expect(result.flow).toStartWith(
    [
      'appId: com.example',
      '---',
      '- launchApp:',
      '    clearState: true',
      '    arguments:',
      '      devOrganization: run-1',
    ].join('\n'),
  );
  expect(result.flow.match(/clearState/gu)).toHaveLength(1);
  expect(result.flow.match(/devOrganization: run-1/gu)).toHaveLength(2);
});

test('an offline step is left out of an iOS flow, and one sentence names it', () => {
  const steps = journey([open('/'), offline(true), see(button('Open studio'))]);
  const ios = toMaestro(steps, 'com.example', { platform: 'ios' });
  expect(ios.flow).not.toContain('setAirplaneMode');
  expect(ios.left).toEqual([
    'Step 2 (offline) has no form on iOS, so the iOS flow stays online and does not prove it.',
  ]);
  expect(toMaestro(steps, 'com.example', { platform: 'android' }).flow).toContain(
    'setAirplaneMode: enabled',
  );
});

test('a value with quotes and pattern characters is quoted and escaped', () => {
  const result = toMaestro(
    journey([tap(text('Save (draft) "now"')), see(text('Saved'))]),
    'com.example',
  );
  expect(result.flow).toContain('text: Save \\(draft\\) "now"');
});

/** Whether a loaded export is the data of a journey: a title and a list of steps. */
function isJourney(value: unknown): value is JourneyData {
  return typeof value === 'object' && value !== null && 'steps' in value && 'title' in value;
}

test('each data journey of this repository compiles to a native flow', async () => {
  const root = path.resolve(import.meta.dir, '../..');
  const files = [...new Bun.Glob('features/*/journeys/*.journey.ts').scanSync({ cwd: root })];
  // The native runner opens a path through the URL scheme of the app, as tools/journeys/native.ts reads it.
  const app = await Bun.file(path.join(root, 'apps/app/app.json')).json();
  const scheme: string = app.expo.scheme;
  const previous = process.env.JOURNEY_COMPILE;
  process.env.JOURNEY_COMPILE = '1';
  try {
    for (const file of files.toSorted()) {
      const loaded: Record<string, unknown> = await import(path.join(root, file));
      const found = Object.values(loaded).filter((value) => isJourney(value));
      // One journey to a file, and each step has a native form or the `webOnly` mark.
      expect({ file, journeys: found.length }).toEqual({ file, journeys: 1 });
      for (const data of found) {
        expect(toMaestro(data, 'com.example', { scheme }).flow).toStartWith(
          'appId: com.example\n---\n',
        );
      }
    }
  } finally {
    if (previous === undefined) {
      delete process.env.JOURNEY_COMPILE;
    } else {
      process.env.JOURNEY_COMPILE = previous;
    }
  }
});
