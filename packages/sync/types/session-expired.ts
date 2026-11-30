import { Schema } from 'effect';

/**
 * The close code of a socket whose sign-in expired, such as a token of the
 * gate in front of the server that is past its time. The client keeps its
 * local database and its unsent changes, and connects again. The gate then
 * asks the person to sign in once more.
 */
export const sessionExpiredCode = 4408;

/** The sign-in expired. The client keeps its local database and connects again. */
export class SessionExpired extends Schema.TaggedError<SessionExpired>()('SessionExpired', {
  code: Schema.Literal(sessionExpiredCode),
}) {}
