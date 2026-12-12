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
async function startDev(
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

/**
 * The Chromium unit tests need no app. Start them alongside the dev command
 * and wait for both before running Playwright, keeping the worker cap intact.
 */
function startBrowserTests(root: string) {
  const tracked = Bun.spawnSync(['git', 'ls-files', '-z', '--', 'packages/*.browser.test.ts'], {
    cwd: root,
  });
  const files = tracked.stdout.toString().split('\0').filter(Boolean);
  if (tracked.exitCode !== 0 || !files.length) {
    throw new Error('Cannot find the tracked browser tests.');
  }
  console.log(`Running ${files.length} browser test files while the dev servers start.`);
  return Bun.spawn([process.execPath, 'test', ...files.map((file) => `./${file}`)], {
    cwd: root,
    stdout: 'inherit',
    stderr: 'inherit',
  });
}

/** Clean up only our own servers when either prerequisite fails. */
export async function startServers(
  root: string,
  apps: ReadonlyArray<DevApp>,
  urls: ReadonlyMap<string, string>,
  checkBrowser = false,
) {
  if (!checkBrowser) {
    return startDev(root, apps, urls);
  }
  const browser = startBrowserTests(root);
  const [dev, tests] = await Promise.allSettled([startDev(root, apps, urls), browser.exited]);
  if (dev.status === 'rejected') {
    throw dev.reason;
  }
  if (tests.status === 'rejected' || tests.value !== 0) {
    if (dev.value) {
      await stopServers(dev.value);
    }
    throw new Error('The browser unit tests failed.');
  }
  return dev.value;
}
