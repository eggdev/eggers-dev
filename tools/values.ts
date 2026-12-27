/** Narrow untrusted config fields and operating system errors at their boundaries. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export function fields(value: unknown): Record<string, unknown> {
  if (value === undefined || value === null) {
    return {};
  }
  if (!isRecord(value)) {
    throw new Error('Expected a configuration object.');
  }
  return value;
}
export function includes<T>(allowed: ReadonlyArray<T>, value: unknown): value is T {
  return allowed.some((item) => item === value);
}
export function errorCode(error: unknown) {
  return isRecord(error) ? error['code'] : undefined;
}
