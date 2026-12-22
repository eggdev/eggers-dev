import { Schema } from 'effect';

export class StudioHttpError extends Schema.TaggedError<StudioHttpError>()('StudioHttpError', {
  status: Schema.Number,
  message: Schema.String,
}) {}
