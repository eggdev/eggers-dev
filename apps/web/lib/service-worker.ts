function register() {
  void navigator.serviceWorker.register('/sw.js');
}

/**
 * Registers the service worker after the page loads, in a production web build
 * only. `tools/web/service-worker.ts` generates `sw.js` with `--assets-only`.
 */
export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) {
    return;
  }
  if (document.readyState === 'complete') {
    register();
  } else {
    globalThis.window.addEventListener('load', register, { once: true });
  }
}
