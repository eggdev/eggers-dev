import { expect, test } from 'bun:test';

import * as Origins from '@repo/sync/config/origins';
import { Option } from 'effect';

test('with no SYNC_ORIGINS, only loopback origins may open the socket', () => {
  const none = Option.none<ReadonlyArray<string>>();
  expect(Origins.originAllowed('http://localhost:5173', none)).toBe(true);
  expect(Origins.originAllowed('http://clutch.localhost:1355', none)).toBe(true);
  expect(Origins.originAllowed('http://127.0.0.1:4000', none)).toBe(true);
  expect(Origins.originAllowed('https://evil.example', none)).toBe(false);
  expect(Origins.originAllowed('http://localhost.evil.example', none)).toBe(false);
  expect(Origins.originAllowed('not a url', none)).toBe(false);
});

test('with SYNC_ORIGINS, only the listed origins may open the socket', () => {
  const listed = Option.some(['https://app.example.com']);
  expect(Origins.originAllowed('https://app.example.com', listed)).toBe(true);
  expect(Origins.originAllowed('http://localhost:5173', listed)).toBe(false);
  expect(Origins.originAllowed('https://app.example.com.evil.example', listed)).toBe(false);
});

test('a request with no origin is not from a page, so it passes', () => {
  expect(Origins.originAllowed(undefined, Option.none())).toBe(true);
  expect(Origins.originAllowed(undefined, Option.some(['https://app.example.com']))).toBe(true);
});
