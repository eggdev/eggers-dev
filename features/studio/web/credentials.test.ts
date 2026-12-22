import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/credentials-screen';
import { CredentialsScreen } from '@features/studio/web/credentials';

const cert = (field: 'link' | 'year', value: string) =>
  Screen.Change.CertificationEdited({ id: 'cert', field, value });

test('certification edits normalize a pasted badge address and validate the year', () => {
  expect(Screen.credentialValue(cert('link', '  credly.com/badges/1  '))).toEqual({
    problem: undefined,
    value: 'https://credly.com/badges/1',
  });
  expect(Screen.credentialValue(cert('year', 'next')).problem).toBeDefined();
  expect(CredentialsScreen.props.make({ pulseVersion: 1 })).toEqual({ pulseVersion: 1 });
});
