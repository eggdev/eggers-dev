/** A migration, imported as text: Wrangler does it by default, and Bun by the `[loader]` of `bunfig.toml`. */
declare module '*.sql' {
  const text: string;
  export default text;
}
