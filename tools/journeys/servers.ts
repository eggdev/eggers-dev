import { isUp } from '@tools/dev';
import type { DevApp } from '@tools/dev';

async function allUp(apps: ReadonlyArray<DevApp>, urls: ReadonlyMap<string, string>) {
  const states = await Promise.all(apps.map((app) => isUp(urls.get(app.name) ?? '', app.health)));
  return states.every(Boolean);
}

/** Cancel the force-stop timer when the dev command exits so Bun can return immediately. */
export async function stopServers(dev: Bun.Subprocess) {
  dev.kill('SIGINT');
  const force = setTimeout(() => dev.kill('SIGKILL'), 15_000);
  try {
    await dev.exited;
  } finally {
    clearTimeout(force);
  }
}

/** Starts the missing dev servers through the dev command, and waits until each one answers. */
export async function startServers(
  root: string,
  apps: ReadonlyArray<DevApp>,
  urls: ReadonlyMap<string, string>,
): Promise<Bun.Subprocess | null> {
  if (await allUp(apps, urls)) {
    return null;
  }
  const dev = Bun.spawn([process.execPath, 'tools/dev.ts'], {
    cwd: root,
    stdout: 'inherit',
    stderr: 'inherit',
  });
  const until = Date.now() + 180_000;
  while (Date.now() < until) {
    if (dev.exitCode !== null) {
      throw new Error(`The dev command stopped (exit ${dev.exitCode}). Read its output above.`);
    }
    if (await allUp(apps, urls)) {
      return dev;
    }
    await Bun.sleep(500);
  }
  await stopServers(dev);
  throw new Error('The dev servers did not answer within 180 seconds.');
}
