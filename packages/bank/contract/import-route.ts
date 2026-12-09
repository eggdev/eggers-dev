import { route } from '@repo/sync/contract/route';

/**
 * The import of `tools/bank-import.ts`. Only the Cloudflare Access service
 * token that the API names in `ACCESS_BANK_IMPORT_CLIENT_ID` may call it.
 * `text` is a block, bare or in its fence. `roleId` imports onto that role,
 * as the screen's `?role=` does. `dryRun` writes nothing.
 */
export const importBankBlock = route('bank/import-block', {
  method: 'POST',
  path: '/studio/bank-import',
  body: { text: 'string', roleId: 'string?', dryRun: 'boolean?' },
  says: "An agent on the owner's machine imports a bank-import block, as the import screen does.",
});
