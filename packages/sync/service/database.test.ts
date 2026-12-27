import { expect, test } from 'bun:test';

import * as Fields from '@repo/sync/contract/fields';
import * as Database from '@repo/sync/service/database';

test('stored lists preserve SQL null defaults and validate parsed and serialized rows', () => {
  const kind = Fields.list(Fields.shape({ name: 'string' }));
  expect(Database.fromJson(null, kind)).toEqual([]);
  expect(Database.fromJson('[{"name":"Go"}]', kind)).toEqual([{ name: 'Go' }]);
  expect(Database.fromJson([{ name: 'Rust' }], kind)).toEqual([{ name: 'Rust' }]);
  for (const bad of ['', '[', 'null', '{}', '[{"name":2}]', [false]]) {
    expect(() => Database.fromJson(bad, kind)).toThrow();
  }
});
