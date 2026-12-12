/** Read the checked-in employer metadata table as text in Vite, Wrangler, and Bun. */
declare module '*/company-metadata.txt?raw' {
  const text: string;
  export default text;
}

declare module '*/company-metadata.txt' {
  const text: string;
  export default text;
}
