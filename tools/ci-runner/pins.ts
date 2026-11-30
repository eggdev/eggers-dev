/**
 * The versions that the runner image bakes in, read from the files that pin
 * them: the mise tools of mise.toml and Playwright of bun.lock. pins.json
 * records them. build.sh builds from pins.json and the image keeps a copy.
 * pins.test.ts fails when pins.json no longer matches these files.
 * Write it again with: bun tools/ci-runner/pins.ts --write.
 * See docs/contributing/setup/ci-runners.md#what-the-image-holds.
 */
export type Pins = {
  mise: Record<string, string>;
  playwright: string;
};

export const pinsFile = 'tools/ci-runner/pins.json';

export async function readPins(root: string): Promise<Pins> {
  const mise = Bun.TOML.parse(await Bun.file(`${root}/mise.toml`).text()) as {
    tools?: Record<string, string | { version?: string }>;
  };
  const tools = Object.fromEntries(
    Object.entries(mise.tools ?? {}).map(([tool, pin]) => [
      tool,
      typeof pin === 'string' ? pin : String(pin.version),
    ]),
  );
  const lock = await Bun.file(`${root}/bun.lock`).text();
  const playwright = [
    ...new Set(
      [...lock.matchAll(/"playwright-core": \["playwright-core@([^"]+)"/gu)].map(
        (match) => match[1],
      ),
    ),
  ];
  if (playwright.length !== 1) {
    throw new Error(
      `bun.lock must pin exactly one playwright-core. Found: ${playwright.join(', ') || 'none'}.`,
    );
  }
  return { mise: tools, playwright: String(playwright[0]) };
}

export const formatPins = (pins: Pins) => `${JSON.stringify(pins, null, 2)}\n`;

if (import.meta.main) {
  const text = formatPins(await readPins(process.cwd()));
  if (process.argv.includes('--write')) {
    await Bun.write(pinsFile, text);
    console.log(`Wrote ${pinsFile}. Run tools/ci-runner/install.sh after the merge.`);
  } else {
    process.stdout.write(text);
  }
}
