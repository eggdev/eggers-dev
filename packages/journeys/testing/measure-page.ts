/**
 * The script that each document of a measured journey runs before the app.
 * See measure.ts, which installs it and reads what it sends.
 */

/** The binding that the page script calls, and the flush it defines. */
export const binding = '__clutchMeasure';

/**
 * Runs in each document of the context, before the app. It sends each click,
 * key press and layout shift with no recent input to the binding. A string,
 * since this package's types have no DOM.
 */
export const pageScript = `(() => {
  if (window !== window.top || window.__clutchFlush) return;
  const doc = Math.random().toString(36).slice(2);
  const send = (event) => window.${binding}(event);
  const describe = (node) => {
    const element = node && (node.nodeType === 1 ? node : node.parentElement);
    if (!element) return 'an element that is gone';
    let name = element.tagName.toLowerCase();
    if (element.id) name += '#' + element.id;
    for (const attribute of ['data-testid', 'aria-label']) {
      const value = element.getAttribute(attribute);
      if (value) name += '[' + attribute + '="' + value + '"]';
    }
    const line = (element.innerText || element.textContent || '').trim().split('\\n')[0] || '';
    const text = line.replace(/\\s+/g, ' ').slice(0, 40);
    return text ? name + ' "' + text + '"' : name;
  };
  const shifts = (entries) =>
    entries
      .filter((entry) => !entry.hadRecentInput)
      .map((entry) =>
        send({
          kind: 'shift',
          doc,
          page: location.pathname,
          at: entry.startTime,
          value: entry.value,
          elements: (entry.sources || []).map((source) => describe(source.node)),
        }),
      );
  const observer = new PerformanceObserver((list) => shifts(list.getEntries()));
  observer.observe({ type: 'layout-shift', buffered: true });
  window.__clutchFlush = () => Promise.all(shifts(observer.takeRecords()));
  // An element that a press activates. A press on anything else counts only as a short, still tap.
  const control =
    'a[href], button, input, select, textarea, summary, label, [contenteditable=""], [contenteditable="true"], ' +
    ['button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option']
      .map((role) => '[role="' + role + '"]')
      .join(', ');
  // One activation in each task, so a label that clicks its field, or a click
  // that sends a form, counts once.
  let counted = false;
  const activate = () => {
    if (counted) return;
    counted = true;
    setTimeout(() => (counted = false), 0);
    send({ kind: 'click' });
  };
  let activationSeq = 0;
  const markActivation = () => {
    activationSeq += 1;
  };
  let press = null;
  addEventListener('pointerdown', (event) => {
    if (event.isTrusted) {
      markActivation();
      if (event.isPrimary) press = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    }
  }, true);
  addEventListener('click', (event) => {
    if (!event.isTrusted) return;
    markActivation();
    const down = press;
    press = null;
    // A key, such as Space or Enter on a button, fires a click with no pointer.
    const fromKey = event.detail === 0;
    const onControl = event.target instanceof Element && event.target.closest(control) !== null;
    const tap =
      down !== null &&
      Math.hypot(event.clientX - down.x, event.clientY - down.y) < 10 &&
      event.timeStamp - down.at < 500;
    if (fromKey || onControl || tap) activate();
  }, true);
  // A choice in a <select> fires no click. A test driver fires the change itself, so it is not trusted.
  addEventListener('change', (event) => {
    markActivation();
    if (event.target instanceof HTMLSelectElement) activate();
  }, true);
  addEventListener('input', () => {
    markActivation();
  }, true);
  // Enter in a form with no submit button sends it with no click.
  addEventListener('submit', (event) => {
    markActivation();
    if (event.isTrusted && event.submitter === null) activate();
  }, true);
  // A native control fires a click for Space or Enter. A WAI-ARIA widget, such
  // as a div with role=button, handles the key itself and fires no click.
  // An editor takes Space and Enter as text, so neither is an activation there.
  const native =
    'a[href], button, input, select, textarea, summary, label, [contenteditable=""], [contenteditable="true"]';
  addEventListener('keydown', (event) => {
    if (!event.isTrusted || event.repeat) return;
    markActivation();
    send({ kind: 'key', key: event.key });
    const widget = event.target instanceof Element ? event.target.closest(control) : null;
    // Space does not follow a link, so only Enter activates role=link.
    const key = event.key === 'Enter' || (event.key === ' ' && !(widget && widget.matches('[role="link"]')));
    if (key && widget && !widget.matches(native)) activate();
  }, true);

  // Detect empty-state flashes: [data-empty-state] appears and is later removed while real
  // content mounts inside <main> without an intervening user action.
  const trackedEmpty = new Map();
  let pendingRemoved = [];
  const emptyFlashWindowMs = 5000;
  const isEmptyVisible = (el) => {
    if (!el.isConnected || el.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
    const box = el.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0) return false;
    for (let cur = el; cur !== null; cur = cur.parentElement) {
      const style = getComputedStyle(cur);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
        return false;
      }
    }
    return true;
  };
  const recordEmptyNode = (el) => {
    if (!(el instanceof Element) || trackedEmpty.has(el) || !isEmptyVisible(el)) return;
    const text = (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 80);
    const container = el.parentElement;
    trackedEmpty.set(el, {
      seq: activationSeq,
      appearedAt: performance.now(),
      text,
      page: location.pathname,
      container,
      containerParent: container ? container.parentElement : null,
    });
  };
  const scanEmpty = (root) => {
    if (!(root instanceof Element)) return;
    if (root.matches('[data-empty-state]')) recordEmptyNode(root);
    for (const el of root.querySelectorAll('[data-empty-state]')) recordEmptyNode(el);
  };
  const isRealContentNode = (node) => {
    if (node.nodeType === 3) {
      return (node.textContent || '').trim().length > 0;
    }
    if (!(node instanceof Element)) return false;
    if (
      node.matches(
        '[data-empty-state], [data-slot="data-loading"], [aria-hidden="true"], [aria-busy="true"]',
      )
    ) {
      return false;
    }
    if (
      node.closest('header, nav, [data-empty-state], [data-slot="data-loading"], [aria-hidden="true"]')
    ) {
      return false;
    }
    const nestedEmpty = node.querySelector('[data-empty-state]');
    if (
      nestedEmpty &&
      (node.textContent || '').trim() === (nestedEmpty.textContent || '').trim()
    ) {
      return false;
    }
    return (
      (node.textContent || '').trim().length > 0 ||
      node.querySelector('table, ul, ol, [role="list"], [role="listitem"], form, input, button, a') !==
        null
    );
  };
  const sameRegion = (item, target) => {
    if (item.container && item.container.isConnected) {
      return target === item.container || item.container.contains(target);
    }
    if (item.containerParent && item.containerParent.isConnected) {
      return target === item.containerParent;
    }
    return false;
  };
  const checkEmptyMutations = (records) => {
    const now = performance.now();
    const main = document.querySelector('main') || document.body;
    const contentTargets = [];
    for (const record of records) {
      if (record.type === 'attributes' && record.target instanceof Element) {
        if (record.target.hasAttribute('data-empty-state')) {
          recordEmptyNode(record.target);
        }
        continue;
      }
      const inMain = main !== null && (record.target === main || main.contains(record.target));
      for (const node of record.addedNodes) {
        if (node instanceof Element) scanEmpty(node);
        if (inMain && isRealContentNode(node) && record.target instanceof Element) {
          contentTargets.push(record.target);
        }
      }
    }
    for (const [el, info] of [...trackedEmpty.entries()]) {
      if (!el.isConnected || !el.hasAttribute('data-empty-state')) {
        trackedEmpty.delete(el);
        if (
          activationSeq === info.seq &&
          now - info.appearedAt <= emptyFlashWindowMs &&
          info.page === location.pathname
        ) {
          pendingRemoved.push({ ...info, removedAt: now });
        }
      }
    }
    if (pendingRemoved.length > 0 && contentTargets.length > 0) {
      const remaining = [];
      for (const item of pendingRemoved) {
        if (activationSeq > item.seq || item.page !== location.pathname) continue;
        const matched = contentTargets.some((target) => sameRegion(item, target));
        if (matched && now - item.removedAt <= 1000) {
          const duration = Math.round(item.removedAt - item.appearedAt);
          const detail =
            'Empty state ' +
            (item.text ? '"' + item.text + '" ' : '') +
            'flashed for ' +
            duration +
            'ms on ' +
            item.page +
            ' before real content mounted without user action.';
          send({ kind: 'empty-flash', detail });
        } else {
          remaining.push(item);
        }
      }
      pendingRemoved = remaining.filter((item) => now - item.removedAt <= 1000);
    } else if (pendingRemoved.length > 0) {
      pendingRemoved = pendingRemoved.filter(
        (item) =>
          activationSeq === item.seq &&
          item.page === location.pathname &&
          now - item.removedAt <= 1000,
      );
    }
  };
  if (document.documentElement) scanEmpty(document.documentElement);
  const emptyObserver = new MutationObserver(checkEmptyMutations);
  emptyObserver.observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['data-empty-state'],
  });
})();`;
