import { expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import path from 'node:path';

import * as Steps from '@repo/journeys/testing/steps';
import type { JourneyData } from '@repo/journeys/types/steps';
import { toMaestro } from '@tools/journeys/maestro';
import { parse } from 'yaml';

const journey = (steps: JourneyData['steps']): JourneyData => ({ title: 'a visitor', steps });

test('a journey compiles to a Maestro flow with one command per step', () => {
  const result = toMaestro(
    journey([
      Steps.open('/'),
      Steps.see(Steps.button('Open notes')),
      Steps.tap(Steps.button('Open notes')),
      Steps.see(Steps.heading('General', 1)),
      Steps.fill(Steps.field('New note'), 'Milk'),
      Steps.submit(Steps.field('New note')),
      Steps.gone(Steps.text('Empty')),
      Steps.offline(true),
      Steps.shot('home'),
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
      '      text: Open notes',
      // The first check after a launch waits for the bundle of a debug build too.
      '    timeout: 60000',
      '- tapOn:',
      '    text: Open notes',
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
      `- evalScript: \${network.offline(true)}`,
      '- takeScreenshot: home',
      '',
    ].join('\n'),
  );
  expect(result.outcomes).toEqual([]);
  expect(result.left).toEqual([]);
});

test('each outcome counts the taps and submits since the one before it', () => {
  const result = toMaestro(
    journey([
      Steps.open('/'),
      Steps.tap(Steps.button('Sign up')),
      Steps.tap(Steps.button('Create account')),
      Steps.outcome('signed-up', { url: '/home', text: 'Welcome' }),
      Steps.tap(Steps.button('Verify email')),
      Steps.submit(Steps.field('Code')),
      Steps.outcome('email-verified', { text: 'Email verified' }),
      Steps.outcome('signed-out', { text: 'Signed out' }),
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
      Steps.open('/'),
      Steps.webOnly(Steps.accessible('home'), 'axe reads a web page'),
      Steps.webOnly(Steps.onSecond(Steps.open('/')), 'a native run has one device'),
      Steps.tap(Steps.button('Open notes')),
      Steps.see(Steps.heading('General', 1)),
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
  const unexplained = { ...Steps.accessible('home'), only: 'web' as const };
  expect(() =>
    toMaestro(
      journey([Steps.open('/'), unexplained, Steps.see(Steps.button('Add'))]),
      'com.example',
    ),
  ).toThrow('Step 2 (accessible) is web only with no reason.');
});

test('a native flow with no check does not compile, since it would prove nothing', () => {
  expect(() => toMaestro(journey([Steps.open('/')]), 'com.example')).toThrow(
    'The native flow has no `see`, `gone` or `outcome` step',
  );
  expect(() =>
    toMaestro(
      journey([
        Steps.open('/'),
        Steps.webOnly(Steps.see(Steps.button('Add')), 'a native run has one device'),
      ]),
      'com.example',
    ),
  ).toThrow('The native flow has no `see`, `gone` or `outcome` step');
});

test('a step that opens a path uses the URL scheme of the app, and needs one', () => {
  const steps = journey([Steps.open('/notes'), Steps.see(Steps.heading('General', 1))]);
  expect(toMaestro(steps, 'com.example', { scheme: 'example' }).flow).toContain(
    'openLink: example://notes',
  );
  expect(() => toMaestro(steps, 'com.example')).toThrow(
    'Step 1 (open) opens /notes, and the app names no URL scheme.',
  );
});

test('a step with no native form and no webOnly mark fails the compile, and names the step', () => {
  expect(() =>
    toMaestro(journey([Steps.open('/'), Steps.accessible('home')]), 'com.example'),
  ).toThrow(
    'Step 2 (accessible) has no native form. Mark it with webOnly(...) if the native flow does not need it.',
  );
  expect(() =>
    toMaestro(
      journey([Steps.open('/'), Steps.onSecond(Steps.tap(Steps.button('Add')))]),
      'com.example',
    ),
  ).toThrow('Step 2 (tap) runs on the second device, which has no native form.');
});

test('a native flow that ends on an act with no check after it does not compile', () => {
  // The check of the tap runs on web only, so the device would prove nothing about it.
  expect(() =>
    toMaestro(
      journey([
        Steps.open('/'),
        Steps.see(Steps.button('Add')),
        Steps.tap(Steps.button('Add')),
        Steps.webOnly(Steps.see(Steps.text('Added')), 'a native run has one device'),
      ]),
      'com.example',
    ),
  ).toThrow(
    'Step 3 (tap) is the last act of the native flow, and no `see`, `gone` or `outcome` follows it on the device.',
  );
});

test('a clock step has no native form, so it needs the web mark', () => {
  expect(() => toMaestro(journey([Steps.open('/'), Steps.advance(5000)]), 'com.example')).toThrow(
    'Step 2 (advance) has no native form.',
  );
  const marked = toMaestro(
    journey([
      Steps.open('/'),
      Steps.webOnly(Steps.advance(5000), 'the clock of the browser'),
      Steps.see(Steps.button('Add')),
    ]),
    'com.example',
  );
  expect(marked.left).toHaveLength(1);
});

test('an outcome with a path and no text has no native form', () => {
  expect(() =>
    toMaestro(journey([Steps.outcome('signed-up', { url: '/home' })]), 'com.example'),
  ).toThrow('Step 1 (outcome) has no native form.');
});

test('the first launch clears the state of the app, and each launch passes the arguments of the run with a leading dash', () => {
  const result = toMaestro(
    journey([
      Steps.open('/'),
      Steps.see(Steps.button('Open notes')),
      Steps.open('/'),
      Steps.see(Steps.button('Open notes')),
    ]),
    'com.example',
    { arguments: { devOrganization: 'run-1', RCT_jsLocation: 'app.localhost:1355' } },
  );
  expect(result.flow).toStartWith(
    [
      'appId: com.example',
      '---',
      '- launchApp:',
      '    clearState: true',
      '    arguments:',
      '      -devOrganization: run-1',
      '      -RCT_jsLocation: app.localhost:1355',
    ].join('\n'),
  );
  expect(result.flow.match(/clearState/gu)).toHaveLength(1);
  expect(result.flow.match(/-devOrganization: run-1/gu)).toHaveLength(2);
  const commands: { launchApp?: { arguments?: unknown } }[] = parse(
    result.flow.split('---\n')[1] ?? '',
  );
  expect(commands[0]?.launchApp?.arguments).toEqual({
    '-devOrganization': 'run-1',
    '-RCT_jsLocation': 'app.localhost:1355',
  });
});

test('an offline step cuts the dev link through the network of the runner, on each platform', () => {
  const result = toMaestro(
    journey([
      Steps.open('/'),
      Steps.offline(true),
      Steps.see(Steps.button('Open notes')),
      Steps.offline(false),
    ]),
    'com.example',
  );
  expect(result.left).toEqual([]);
  const commands: unknown[] = parse(result.flow.split('---\n')[1] ?? '');
  expect(commands).toContainEqual({ evalScript: `\${network.offline(true)}` });
  expect(commands.at(-1)).toEqual({ evalScript: `\${network.offline(false)}` });
});

test('a later launch is a relaunch, and a see right after one waits for a debug bundle unless it names a wait', () => {
  const result = toMaestro(
    journey([
      Steps.open('/'),
      Steps.see(Steps.text('Home')),
      Steps.see(Steps.text('Ready')),
      Steps.open('/'),
      Steps.see(Steps.text('Home'), { within: 1000 }),
    ]),
    'com.example',
  );
  const commands: unknown[] = parse(result.flow.split('---\n')[1] ?? '');
  const launches = commands.filter((item) => JSON.stringify(item).includes('App'));
  expect(launches).toEqual([{ launchApp: { clearState: true } }, 'stopApp', 'launchApp']);
  const waits = commands.map((item) => /"timeout":(\d+)/u.exec(JSON.stringify(item))?.[1]);
  expect(waits.filter(Boolean)).toEqual(['60000', '10000', '1000']);
});

test('a value with quotes and pattern characters is quoted and escaped', () => {
  const result = toMaestro(
    journey([Steps.tap(Steps.text('Save (draft) "now"')), Steps.see(Steps.text('Saved'))]),
    'com.example',
  );
  expect(result.flow).toContain('text: Save \\(draft\\) "now"');
});

test('a step on a field with a value calls a native command of agent-device from a script', () => {
  const target = Steps.fieldWith('Note title', 'Say "hi" \\ bye');
  const { flow } = toMaestro(
    journey([
      Steps.open('/'),
      Steps.see(target),
      Steps.see(target, { within: 3000 }),
      Steps.fill(target, 'New "title"'),
      Steps.tap(target),
      Steps.submit(target),
      Steps.gone(target),
    ]),
    'com.example',
  );
  const commands: Record<string, unknown>[] = parse(flow.split('---\n')[1] ?? '');
  // The selector escapes each quote and backslash, and the script holds it as a JSON string.
  const selector = JSON.stringify('label="Note title" value="Say \\"hi\\" \\\\ bye"');
  expect(commands.slice(1)).toEqual([
    { evalScript: `\${device.wait(${selector}, 60000)}` },
    { evalScript: `\${device.wait(${selector}, 3000)}` },
    { evalScript: `\${device.fill(${selector}, "New \\"title\\"")}` },
    { evalScript: `\${device.press(${selector})}` },
    { evalScript: `\${device.submit(${selector})}` },
    { evalScript: `\${device.gone(${selector}, 10000)}` },
  ]);
});

const tools = {
  url: 'http://api.example.localhost:1355/mcp',
  headers: { 'x-dev-organization-id': 'run-1' },
};

/** Whether a loaded export is the data of a journey: a title and a list of steps. */
function isJourney(value: unknown): value is JourneyData {
  return typeof value === 'object' && value !== null && 'steps' in value && 'title' in value;
}

test('each data journey of this repository compiles to a native flow', async () => {
  const root = path.resolve(import.meta.dir, '../..');
  if (!existsSync(path.join(root, 'apps/native'))) {
    return;
  }
  const files = [...new Bun.Glob('features/*/journeys/*.journey.ts').scanSync({ cwd: root })];
  const previous = process.env['JOURNEY_COMPILE'];
  process.env['JOURNEY_COMPILE'] = '1';
  try {
    for (const file of files.toSorted()) {
      const loaded: Record<string, unknown> = await import(path.join(root, file));
      const found = Object.values(loaded).filter((value) => isJourney(value));
      // One journey to a file, and each step has a native form or the `webOnly` mark.
      expect({ file, journeys: found.length }).toEqual({ file, journeys: 1 });
      for (const data of found) {
        // A generated journey opens its own route, which needs the URL scheme of the app.
        expect(toMaestro(data, 'com.example', { tools, scheme: 'example' }).flow).toStartWith(
          'appId: com.example\n---\n',
        );
      }
    }
  } finally {
    if (previous === undefined) {
      delete process.env['JOURNEY_COMPILE'];
    } else {
      process.env['JOURNEY_COMPILE'] = previous;
    }
  }
});
