import { expect, test } from 'bun:test';

import * as Paths from '@tools/check-config-paths';
import { inRepo } from '@tools/testing/in-repo';

test('paths resolve in their workspace and target names include workspace-owned checks', async () => {
  const problems = await inRepo(
    {
      'package.json': JSON.stringify({
        workspaces: ['apps/*'],
        nx: { targets: { checks: { dependsOn: ['lint'] }, lint: {} } },
      }),
      'apps/site/package.json': '{"nx":{"targets":{"test-browser":{}}}}',
      'apps/site/main.ts': '',
      'knip.jsonc':
        '{"workspaces":{"apps/*":{"entry":["main.ts","gone.ts","**/*.test.ts"],}, "packages/ghost":{}}}',
      'oxlint.config.ts':
        "export default {files:['apps/site/main.ts','apps/site/old.ts'],jsPlugins:[{specifier:'./tools/missing.mjs'}]};",
      'docs/contributing/architecture/primitives.yaml':
        'primitives: [{code: [apps/site/], docs: [missing.md#here]}]',
    },
    (root) => Paths.configProblems(root, ['checks', 'test-browser', 'bad'], ['lint']),
  );
  expect(problems.join('\n')).toContain('apps/site/gone.ts');
  expect(problems.join('\n')).toContain('packages/ghost');
  expect(problems.join('\n')).toContain('tools/missing.mjs');
  expect(problems.join('\n')).toContain('apps/site/old.ts');
  expect(problems.join('\n')).toContain('missing.md');
  expect(problems.join('\n')).toContain('bad');
  expect(problems.join('\n')).toContain('lint');
  expect(problems).toHaveLength(7);
});
