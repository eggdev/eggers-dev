/*
 * The reader of the fields of a bank-import block: each field by its kind,
 * with the plain problem of a value of another kind. `readImport` in
 * `import.ts` and the checks in `import-items.ts` read each item with it.
 */

/** The fields of one object of a block. */
export type Fields = Readonly<globalThis.Record<string, unknown>>;

/** Whether a value of a block is one object in { }. */
export const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !globalThis.Array.isArray(value);

/** A reader of one object's fields, which collects the problems of each field it reads. */
export function reader(fields: Fields) {
  const problems: string[] = [];
  return {
    problems,
    /** A text field. A missing one is ''. */
    text(name: string): string {
      const value = fields[name];
      if (value === undefined || value === null) {
        return '';
      }
      if (typeof value !== 'string') {
        problems.push(`"${name}" is not text. Put its value in quotes.`);
        return '';
      }
      return value;
    },
    /** A true or false field. A missing one is false. */
    flag(name: string): boolean {
      const value = fields[name];
      if (value === undefined || value === null) {
        return false;
      }
      if (typeof value !== 'boolean') {
        problems.push(`"${name}" is not true or false.`);
        return false;
      }
      return value;
    },
    /** A list field. A missing one is empty. */
    list(name: string): ReadonlyArray<unknown> {
      const value = fields[name];
      if (value === undefined || value === null) {
        return [];
      }
      if (!globalThis.Array.isArray(value)) {
        problems.push(`"${name}" is not a list. Put its items in [ ].`);
        return [];
      }
      return value;
    },
    /** A problem of a text over the bank's limit. */
    max(label: string, value: string, limit: number) {
      if (value.length > limit) {
        problems.push(`The ${label} has ${value.length} characters. It takes at most ${limit}.`);
      }
    },
    /** A problem of a text that must hold something. */
    needs(value: string, problem: string) {
      if (value.trim() === '') {
        problems.push(problem);
      }
    },
  };
}
