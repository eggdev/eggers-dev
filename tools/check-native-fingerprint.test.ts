import { expect, test } from 'bun:test';

import * as CheckNativeFingerprint from '@tools/check-native-fingerprint';

test('rejects a changed native-fingerprint.json with no native input change', () => {
  expect(
    CheckNativeFingerprint.checkNativeFingerprintForDiff([
      'apps/native/native-fingerprint.json',
      'apps/native/src/app.ts',
    ]),
  ).toEqual([
    'apps/native/native-fingerprint.json: changed with no native code, config, dependency, or patch change in this diff. Revert apps/native/native-fingerprint.json unless a native input changed. See docs/contributing/setup/native.md#native-builds.',
  ]);
});

test('allows a changed native-fingerprint.json alongside real native inputs', () => {
  for (const input of [
    'apps/native/ios/Podfile',
    'apps/native/android/build.gradle',
    'apps/native/app.json',
    'apps/native/app.config.ts',
    'apps/native/eas.json',
    'apps/native/fingerprint.config.cjs',
    'apps/native/package.json',
    'apps/native/modules/expo-audio/index.ts',
    'patches/expo-camera@58.0.14.patch',
    'bun.lock',
    'package.json',
    'packages/foo/ios/Bar.swift',
  ]) {
    expect(
      CheckNativeFingerprint.checkNativeFingerprintForDiff([
        'apps/native/native-fingerprint.json',
        input,
      ]),
    ).toEqual([]);
  }
});
