import { Schema } from 'effect';

/**
 * The spend ledger could not be read or written. `detail` is a sentence for
 * the log, with no prompt and no answer. A call it cannot admit is refused;
 * a hold it cannot settle stays held.
 */
export class LedgerFailed extends Schema.TaggedError<LedgerFailed>()('LedgerFailed', {
  detail: Schema.String,
}) {}
