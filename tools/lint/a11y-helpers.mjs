/**
 * Shared accessibility analysis helpers for `repo-a11y`.
 */
import { keyOf, propVal, staticText, unwrap, walkChain } from './effect-ui-ast.mjs';

const ignoredWrapperMethods = new Set([
  'children',
  'map',
  'flatMap',
  'filter',
  'push',
  'concat',
  'slice',
  'reduce',
  'forEach',
]);
const ignoredWrapperObjects = new Set(['h', 'Array', 'Object', 'console']);

function isKitCallWrapping(call, argPredicate) {
  if (
    call?.type !== 'CallExpression' ||
    call.callee.type !== 'MemberExpression' ||
    call.callee.computed
  ) {
    return false;
  }
  if (ignoredWrapperMethods.has(call.callee.property.name)) {
    return false;
  }
  if (
    call.callee.object.type === 'Identifier' &&
    ignoredWrapperObjects.has(call.callee.object.name)
  ) {
    return false;
  }
  return call.arguments.some(argPredicate);
}

function containsKitCallWithIdentifier(node, name) {
  if (!node || typeof node !== 'object') {
    return false;
  }
  if (
    node.type === 'CallExpression' &&
    isKitCallWrapping(node, (arg) => arg?.type === 'Identifier' && arg.name === name)
  ) {
    return true;
  }
  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent' || key === 'loc' || key === 'range') {
      continue;
    }
    if (Array.isArray(value) && value.some((item) => containsKitCallWithIdentifier(item, name))) {
      return true;
    }
    if (
      !Array.isArray(value) &&
      value &&
      typeof value === 'object' &&
      containsKitCallWithIdentifier(value, name)
    ) {
      return true;
    }
  }
  return false;
}

export function isWrappedByKitPart(outerNode) {
  let held = outerNode;
  while (
    held.parent &&
    (held.parent.type === 'ConditionalExpression' || held.parent.type === 'LogicalExpression') &&
    held.parent.test !== held
  ) {
    held = held.parent;
  }
  if (isKitCallWrapping(held.parent, (arg) => arg === held)) {
    return true;
  }
  const decl = held.parent;
  const block = decl?.parent?.parent;
  if (
    decl?.type !== 'VariableDeclarator' ||
    decl.init !== held ||
    decl.id.type !== 'Identifier' ||
    decl.parent?.type !== 'VariableDeclaration' ||
    block?.type !== 'BlockStatement'
  ) {
    return false;
  }
  const idx = block.body.indexOf(decl.parent);
  return (
    idx !== -1 &&
    block.body.slice(idx + 1).some((stmt) => containsKitCallWithIdentifier(stmt, decl.id.name))
  );
}

export function isDefinedValue(node) {
  const held = unwrap(node);
  if (!held || (held.type === 'Identifier' && held.name === 'undefined')) {
    return false;
  }
  return !(held.type === 'Literal' && (held.value === false || held.value === null));
}

export function disabledGuard(node, sourceCode) {
  const held = unwrap(node);
  if (!held || (held.type === 'Identifier' && held.name === 'undefined')) {
    return null;
  }
  if (held.type === 'Literal') {
    return held.value === false || held.value === null ? null : { always: true, node: held };
  }
  if (held.type === 'ConditionalExpression') {
    const cOk = isDefinedValue(held.consequent);
    const aOk = isDefinedValue(held.alternate);
    if (cOk && aOk) {
      return { always: true, node: held };
    }
    if (cOk && !aOk) {
      return { expr: unwrap(held.test), text: sourceCode.getText(unwrap(held.test)).trim() };
    }
    if (!cOk && aOk) {
      return { text: `!(${sourceCode.getText(unwrap(held.test)).trim()})` };
    }
    return null;
  }
  if (held.type === 'CallExpression' && held.arguments.length === 1) {
    const arg = unwrap(held.arguments[0]);
    return { expr: arg, text: sourceCode.getText(arg).trim() };
  }
  return { expr: held, text: sourceCode.getText(held).trim() };
}

export function guardsOverlap(a, b, sourceCode) {
  if (!a || !b) {
    return false;
  }
  if ((a.always && b.always) || (a.text && b.text && a.text === b.text)) {
    return true;
  }
  const checkOr = (left, right) =>
    left.expr?.type === 'LogicalExpression' &&
    left.expr.operator === '||' &&
    (sourceCode.getText(unwrap(left.expr.left)).trim() === right.text ||
      sourceCode.getText(unwrap(left.expr.right)).trim() === right.text);
  return (b.text && checkOr(a, b)) || (a.text && checkOr(b, a));
}

export function isBlankBranch(node) {
  const held = unwrap(node);
  if (!held || (held.type === 'Identifier' && held.name === 'undefined')) {
    return true;
  }
  return (
    held.type === 'Literal' && (held.value === null || held.value === false || held.value === '')
  );
}

export function isInChildrenArg(node) {
  let current = node;
  while (current.parent?.type === 'ArrayExpression') {
    current = current.parent;
  }
  const { parent } = current;
  if (
    parent?.type === 'CallExpression' &&
    parent.callee.type === 'MemberExpression' &&
    parent.callee.property.name === 'children'
  ) {
    return true;
  }
  return (
    parent?.type === 'Property' &&
    keyOf(parent) === 'children' &&
    parent.parent?.type === 'ObjectExpression' &&
    parent.parent.parent?.type === 'CallExpression'
  );
}

const focusableTags = new Set(['button', 'input', 'select', 'textarea']);
const focusableComps = new Set([
  'Button',
  'IconButton',
  'DismissButton',
  'Link',
  'Input',
  'TextField',
  'Textarea',
  'Select',
  'Checkbox',
  'Switch',
  'Slider',
  'Toggle',
]);

export function isInertChain(chain) {
  const inertVal = chain.attrs.get('inert');
  return Boolean(inertVal && disabledGuard(inertVal, { getText: () => '' })?.always);
}

export function isFocusableChain(chain) {
  if (
    (chain.rootTag === 'span' || chain.rootTag === 'div') &&
    [...chain.attrs.keys()].some((key) => /^data-.*proxy$/u.test(key) || key === 'data-focus-guard')
  ) {
    return false;
  }
  if (isInertChain(chain)) {
    return false;
  }
  const tabIndex = staticText(chain.attrs.get('tabindex'));
  if (tabIndex === '-1') {
    return false;
  }
  const disabledVal = chain.attrs.get('disabled');
  if (disabledVal && disabledGuard(disabledVal, { getText: () => '' })?.always) {
    return false;
  }
  if (focusableTags.has(chain.rootTag ?? '') || focusableComps.has(chain.rootComp ?? '')) {
    return true;
  }
  return (
    (chain.rootTag === 'a' && chain.attrs.has('href')) ||
    (tabIndex !== null && Number(tabIndex) >= 0)
  );
}

export function findFocusableDescendant(node) {
  const held = unwrap(node);
  if (!held || typeof held !== 'object') {
    return null;
  }
  if (Array.isArray(held)) {
    return held.map(findFocusableDescendant).find(Boolean) ?? null;
  }
  if (held.type === 'CallExpression') {
    const chain = walkChain(held);
    if (isInertChain(chain)) {
      return null;
    }
    return isFocusableChain(chain)
      ? chain.outer
      : (findFocusableDescendant(chain.childrenArgs) ?? null);
  }
  if (held.type === 'ConditionalExpression') {
    return (
      findFocusableDescendant(held.consequent) ?? findFocusableDescendant(held.alternate) ?? null
    );
  }
  if (held.type === 'LogicalExpression') {
    return findFocusableDescendant(held.right);
  }
  if (held.type === 'ArrayExpression') {
    return findFocusableDescendant(held.elements);
  }
  return null;
}

export function isPreventOnlyPasteHandler(handler) {
  if (handler?.type !== 'ArrowFunctionExpression' && handler?.type !== 'FunctionExpression') {
    return false;
  }
  const param = handler.params[0];
  if (param?.type !== 'Identifier') {
    return false;
  }
  const statements =
    handler.body.type === 'BlockStatement'
      ? handler.body.body
      : [{ type: 'ExpressionStatement', expression: handler.body }];
  if (statements.length === 0) {
    return false;
  }
  let hasPrevent = false;
  for (const stmt of statements) {
    const call = stmt.type === 'ExpressionStatement' ? stmt.expression : null;
    if (
      call?.type !== 'CallExpression' ||
      call.callee.type !== 'MemberExpression' ||
      call.callee.computed ||
      call.callee.object.type !== 'Identifier' ||
      call.callee.object.name !== param.name ||
      call.arguments.length > 0
    ) {
      return false;
    }
    const method = call.callee.property.name;
    if (method === 'preventDefault') {
      hasPrevent = true;
    } else if (method !== 'stopPropagation') {
      return false;
    }
  }
  return hasPrevent;
}

export const normalizeCopy = (text) => text.trim().replaceAll(/\s+/gu, ' ').toLowerCase();

function visibleChildText(node) {
  const held = unwrap(node);
  if (!held || (held.type === 'Identifier' && held.name === 'undefined')) {
    return '';
  }
  if (
    held.type === 'Literal' &&
    (held.value === null || held.value === false || held.value === true)
  ) {
    return '';
  }
  const literal = staticText(held);
  if (literal !== null) {
    return literal;
  }
  if (held.type === 'ArrayExpression') {
    const parts = [];
    for (const item of held.elements ?? []) {
      const part = visibleChildText(item);
      if (part === null) {
        return null;
      }
      parts.push(part);
    }
    return parts.join(' ');
  }
  if (held.type === 'CallExpression') {
    const chain = walkChain(held);
    if (
      chain.rootComp === 'Icon' ||
      chain.rootComp === 'Spinner' ||
      staticText(chain.attrs.get('aria-hidden')) === 'true' ||
      chain.classes.some(({ text }) => text.split(/\s+/u).includes('sr-only'))
    ) {
      return '';
    }
    if (chain.rootTag && chain.childrenArgs.length > 0) {
      return visibleChildText({ type: 'ArrayExpression', elements: chain.childrenArgs });
    }
  }
  return null;
}

function visibleTextOf(chain) {
  if (chain.childrenArgs.length > 0) {
    const text = visibleChildText({ type: 'ArrayExpression', elements: chain.childrenArgs });
    return text === null ? null : normalizeCopy(text);
  }
  const optLabel = staticText(propVal(chain.rootOpts, 'label'));
  return optLabel === null ? null : normalizeCopy(optLabel);
}

const interactiveTags = new Set(['button', 'a']);
const interactiveComps = new Set(['Button', 'Link']);
const interactiveRoles = new Set(['button', 'link', 'tab']);

export function interactiveAriaPair(chain) {
  const role = staticText(chain.attrs.get('role'));
  const isInteractive =
    interactiveTags.has(chain.rootTag ?? '') ||
    interactiveComps.has(chain.rootComp ?? '') ||
    interactiveRoles.has(role ?? '');
  if (
    chain.hasSpread ||
    chain.rootComp === 'IconButton' ||
    chain.rootComp === 'DismissButton' ||
    !isInteractive
  ) {
    return null;
  }
  const ariaNode = chain.attrs.get('aria-label');
  const aria = staticText(ariaNode);
  const visible = aria === null ? null : visibleTextOf(chain);
  return aria !== null && visible ? { ariaNode, aria: aria.trim(), visible } : null;
}
