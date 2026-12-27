import { Database } from 'bun:sqlite';
import { expect, test } from 'bun:test';

import * as Migrations from '@repo/sync/service/migrations';

test('nested CASE expressions keep a SQLite trigger together through its closing END', () => {
  const db = new Database(':memory:');
  try {
    const statements = Migrations.splitSqlStatements(`
      CREATE TABLE records (value INTEGER);
      CREATE TABLE audit (label TEXT);
      CREATE TRIGGER audit_insert AFTER INSERT ON records BEGIN
        INSERT INTO audit VALUES (CASE WHEN NEW.value > 0 THEN
          CASE WHEN NEW.value = 1 THEN 'one; END' ELSE 'many' END
          ELSE 'none' END);
        INSERT INTO audit VALUES ('finished');
      END;
      INSERT INTO records VALUES (1);
    `);
    expect(statements).toHaveLength(4);
    for (const statement of statements) {
      db.run(statement);
    }
    expect(db.query('SELECT label FROM audit ORDER BY rowid').all()).toEqual([
      { label: 'one; END' },
      { label: 'finished' },
    ]);
  } finally {
    db.close();
  }
});
