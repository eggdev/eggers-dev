import type { Fingerprint, FingerprintTool } from '@tools/native/build';
import * as NativeDeviceHost from '@tools/native/device-host';

export const recordName = 'native-fingerprint.json';

/**
 * Loads `@expo/fingerprint` from the native app. The template's app lists it in
 * its devDependencies, so the lookup starts from that app's folder.
 */
export async function expoFingerprint(appRoot: string): Promise<FingerprintTool> {
  let entry: string;
  try {
    entry = Bun.resolveSync('@expo/fingerprint', appRoot);
  } catch {
    throw new NativeDeviceHost.DeviceHostError(
      `${appRoot} cannot load @expo/fingerprint. Add it to the app's devDependencies at an exact version. See docs/contributing/setup/native.md#native-builds.`,
    );
  }
  const fingerprint = await import(entry);
  return {
    create: async (root, platform, environment) => {
      if (!environment) {
        return fingerprint.createFingerprintAsync(root, { platforms: [platform] });
      }
      const child = Bun.spawn(
        [
          process.execPath,
          '-e',
          'const tool = await import(Bun.resolveSync("@expo/fingerprint", process.cwd())); console.log(JSON.stringify(await tool.createFingerprintAsync(process.cwd(), {platforms:[process.argv[1]]})));',
          platform,
        ],
        { cwd: root, env: { ...process.env, ...environment }, stdout: 'pipe', stderr: 'pipe' },
      );
      const [output, error, code] = await Promise.all([
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
        child.exited,
      ]);
      if (code !== 0) {
        throw new NativeDeviceHost.DeviceHostError(`Fingerprint failed: ${error.trim()}`);
      }
      return JSON.parse(output.trim().split('\n').at(-1) ?? '') as Fingerprint;
    },
  };
}
