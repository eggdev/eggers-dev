/// <reference types="vite/client" />
declare module '@/dist/server/public-assets.json' {
  const assets: {
    readonly scripts: ReadonlyArray<string>;
    readonly styles: ReadonlyArray<string>;
    readonly preloads: ReadonlyArray<string>;
    readonly studioHtml: string;
  };
  export default assets;
}
