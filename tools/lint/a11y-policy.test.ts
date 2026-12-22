import { beforeAll, expect, test } from 'bun:test';
import path from 'node:path';

import * as LintImports from '@tools/testing/lint-imports';

const root = path.resolve(import.meta.dir, '../..');
const rules = [
  'aria-label-needs-role',
  'dialog-needs-name',
  'no-double-disabled',
  'stable-live-region',
  'no-hidden-live-region',
  'no-hidden-focusable',
  'no-number-input-for-codes',
  'no-paste-block',
  'no-redundant-aria-label',
  'label-in-name',
];

const config = JSON.stringify({
  plugins: [],
  jsPlugins: [{ name: 'repo-a11y', specifier: path.resolve(root, 'tools/lint/a11y-policy.mjs') }],
  rules: Object.fromEntries(rules.map((rule) => [`repo-a11y/${rule}`, 'error'])),
});

const liveSource = [
  "export const a = (h, show, msg) => h.div.children(show ? h.span.attr('role', 'status').children(msg) : null);",
  "export const b = (h, ready, Stack, msg) => h.div.children(ready && Stack(h, { live: 'polite' }).children(msg));",
  "export const c = (h, msg) => h.div.children(h.span.attr('role', 'status').class(msg ? 'text-dense' : 'sr-only').children(msg ?? ''));",
  "export const d = (h, err, Stack) => h.div.children(err ? Stack(h, { live: 'alert' }).children(err) : null);",
].join('\n');

let all: string[] = [];

const only = (...files: ReadonlyArray<string>) => {
  const wanted = new Set(files);
  return all.filter((line) => wanted.has((line.split(' ')[1] ?? '').split(':')[0] ?? ''));
};

beforeAll(async () => {
  const diagnostics = await LintImports.runOxlint(
    {
      'package.json': '{ "workspaces": ["apps/*", "features/*", "packages/*"] }',
      'oxlint.json': config,
      'features/notes/web/aria-role.ts': [
        "export const a = (h) => h.div.attr('aria-label', 'Notes');",
        "export const b = (h) => h.span.attr('aria-labelledby', 'title');",
        "export const c = (h) => h.div.attrs({ role: 'region', 'aria-label': 'Notes' });",
        "export const d = (h, parts) => parts.root(h.div.attr('aria-label', 'Notes'));",
        "export const e = (h, parts) => { const el = h.div.attr('aria-labelledby', 'id'); return parts.content(el, 'v'); };",
        "export const f = (h, extra) => h.div.attrs({ ...extra, 'aria-label': 'Notes' });",
      ].join('\n'),
      'features/notes/web/dialog.ts': [
        "export const a = (h) => h.div.attr('role', 'dialog').children('Body');",
        "export const b = (h) => h.view.prop('role', 'dialog').children('Body');",
        "export const c = (h) => h.dialog.children('Body');",
        "export const d = (h) => h.div.attrs({ role: 'dialog', 'aria-label': 'Confirm' });",
        "export const e = (h) => h.view.prop('role', 'dialog').prop('accessibilityLabel', 'Room');",
        "export const f = (h, parts) => parts.popup(h.div.attr('role', 'dialog'));",
      ].join('\n'),
      'features/notes/web/double-disabled.ts': [
        "export const a = (h) => h.button.attrs({ disabled: '', 'aria-disabled': 'true' });",
        "export const b = (h, blocked) => h.button.attrs({ disabled: blocked ? '' : undefined, 'aria-disabled': blocked ? 'true' : undefined });",
        "export const c = (h, p, blocked, open, col) => p.press(h.button).attrs({ disabled: blocked ? '' : undefined, 'aria-disabled': blocked || (open && !col) ? 'true' : undefined });",
        "export const d = (h, focused, disabled, flag) => h.button.attrs({ disabled: !focused && disabled ? '' : undefined, 'aria-disabled': flag(focused && disabled) });",
        "export const e = (h, Button, blocked, installing) => Button(h).attr('disabled', blocked ? '' : undefined).attr('aria-disabled', installing ? 'true' : undefined);",
      ].join('\n'),
      'features/notes/web/live.ts': liveSource,
      'packages/design-system/ui/web/toast.ts': liveSource,
      'features/notes/native/notes-screen.ts': liveSource,
      'features/notes/web/hidden-live.ts': [
        "export const a = (h) => h.div.attr('role', 'status').class('hidden').children('Saved');",
        "export const b = (h, Stack) => Stack(h, { live: 'polite' }).class('invisible').children('Saved');",
        "export const c = (h) => h.div.attr('role', 'status').class('sr-only').children('Saved');",
        "export const d = (h) => h.div.attr('aria-live', 'off').class('hidden').children('Idle');",
      ].join('\n'),
      'features/notes/web/hidden-focusable.ts': [
        "export const a = (h) => h.button.attr('aria-hidden', 'true').children('Go');",
        "export const b = (h, Button) => h.div.attr('aria-hidden', 'true').children(Button(h, { label: 'Go' }));",
        "export const c = (h) => h.div.attr('aria-hidden', 'true').children(h.a.attr('href', '/x').children('Go'));",
        "export const d = (h) => h.button.attrs({ 'aria-hidden': 'true', tabindex: '-1' }).children('Go');",
        "export const e = (h) => h.div.attrs({ 'aria-hidden': 'true', inert: '' }).children(h.button.children('Go'));",
        "export const f = (h) => h.span.attrs({ 'aria-hidden': 'true', tabindex: '0', 'data-nm-proxy': 'x' });",
      ].join('\n'),
      'features/notes/web/codes.ts': [
        "export const a = (h) => h.input.attrs({ type: 'number', name: 'otp' });",
        "export const b = (h, Input) => Input(h, { type: 'number', placeholder: 'Postal code' });",
        "export const c = (h, TextField) => TextField(h, { type: 'number', label: 'Phone' });",
        "export const d = (h) => h.input.attrs({ type: 'text', inputmode: 'numeric', name: 'otp' });",
        "export const e = (h) => h.input.attrs({ type: 'number', name: 'quantity' });",
      ].join('\n'),
      'features/notes/web/paste.ts': [
        "export const a = (h) => h.input.on('paste', (e) => e.preventDefault());",
        "export const b = (el) => el.addEventListener('paste', (e) => { e.preventDefault(); e.stopPropagation(); });",
        "export const c = (h, read) => h.input.on('paste', (e) => { e.preventDefault(); read(e.clipboardData); });",
      ].join('\n'),
      'features/notes/web/label-name.ts': [
        "export const a = (h, Button, Icon, X) => Button(h, { variant: 'outline' }).attr('aria-label', 'Stop').children(Icon(h, { icon: X }), 'Stop');",
        "export const b = (h) => h.button.attr('aria-label', 'Save').children('Save');",
        "export const c = (h) => h.button.attr('aria-label', 'Remove item').children('Delete');",
        "export const d = (h) => h.button.attr('aria-label', 'Delete item').children('Delete');",
        "export const e = (h, IconButton) => IconButton(h, { icon: 'close', ariaLabel: 'Close' });",
        "export const f = (h, Icon, X) => h.button.attr('aria-label', 'Close').children(Icon(h, { icon: X }));",
      ].join('\n'),
    },
    { config: 'oxlint.json', cwd: true },
  );
  all = diagnostics
    .filter((item) => item.code.startsWith('repo-a11y('))
    .map((item) => `${item.code.slice(10, -1)} ${item.filename}:${item.labels[0]?.span.line}`)
    .toSorted();
});

test('aria-label-needs-role flags bare div/span and skips semantic roles and kit wrappers', () => {
  expect(only('features/notes/web/aria-role.ts')).toEqual([
    'aria-label-needs-role features/notes/web/aria-role.ts:1',
    'aria-label-needs-role features/notes/web/aria-role.ts:2',
  ]);
});

test('dialog-needs-name flags unnamed dialogs and allows named or kit-wrapped dialogs', () => {
  expect(only('features/notes/web/dialog.ts')).toEqual([
    'dialog-needs-name features/notes/web/dialog.ts:1',
    'dialog-needs-name features/notes/web/dialog.ts:2',
    'dialog-needs-name features/notes/web/dialog.ts:3',
  ]);
});

test('no-double-disabled flags overlapping conditions and skips mutually exclusive guards', () => {
  expect(only('features/notes/web/double-disabled.ts')).toEqual([
    'no-double-disabled features/notes/web/double-disabled.ts:1',
    'no-double-disabled features/notes/web/double-disabled.ts:2',
    'no-double-disabled features/notes/web/double-disabled.ts:3',
  ]);
});

test('stable-live-region flags conditional polite regions in web product code and skips design-system and native', () => {
  expect(
    only(
      'features/notes/web/live.ts',
      'packages/design-system/ui/web/toast.ts',
      'features/notes/native/notes-screen.ts',
    ),
  ).toEqual([
    'stable-live-region features/notes/web/live.ts:1',
    'stable-live-region features/notes/web/live.ts:2',
  ]);
});

test('no-hidden-live-region flags hidden and invisible classes on live regions', () => {
  expect(only('features/notes/web/hidden-live.ts')).toEqual([
    'no-hidden-live-region features/notes/web/hidden-live.ts:1',
    'no-hidden-live-region features/notes/web/hidden-live.ts:2',
  ]);
});

test('no-hidden-focusable flags focusable controls inside aria-hidden except sentinels and inert/negative tabindex', () => {
  expect(only('features/notes/web/hidden-focusable.ts')).toEqual([
    'no-hidden-focusable features/notes/web/hidden-focusable.ts:1',
    'no-hidden-focusable features/notes/web/hidden-focusable.ts:2',
    'no-hidden-focusable features/notes/web/hidden-focusable.ts:3',
  ]);
});

test('no-number-input-for-codes flags numeric type on codes/phones/postcodes', () => {
  expect(only('features/notes/web/codes.ts')).toEqual([
    'no-number-input-for-codes features/notes/web/codes.ts:1',
    'no-number-input-for-codes features/notes/web/codes.ts:2',
    'no-number-input-for-codes features/notes/web/codes.ts:3',
  ]);
});

test('no-paste-block flags preventDefault-only paste handlers', () => {
  expect(only('features/notes/web/paste.ts')).toEqual([
    'no-paste-block features/notes/web/paste.ts:1',
    'no-paste-block features/notes/web/paste.ts:2',
  ]);
});

test('no-redundant-aria-label and label-in-name validate button aria-label against visible text', () => {
  expect(only('features/notes/web/label-name.ts')).toEqual([
    'label-in-name features/notes/web/label-name.ts:3',
    'no-redundant-aria-label features/notes/web/label-name.ts:1',
    'no-redundant-aria-label features/notes/web/label-name.ts:2',
  ]);
});
