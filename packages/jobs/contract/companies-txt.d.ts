/** Read the checked-in directory as text in Vite and Bun. */
declare module '*/companies.txt?raw' {
  const text: string;
  export default text;
}

declare module '*/companies.txt' {
  const text: string;
  export default text;
}
