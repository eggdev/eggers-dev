/**
 * Shared Effect UI AST and class-string visitors for repo lint plugins.
 * Imports no other repository file.
 */

export const isTestFile = (file) =>
  /(?:^|\/)(?:test|testing|fixtures)\//u.test(file) ||
  /\.(?:test|spec|pw|journey)\.[cm]?[jt]sx?$/u.test(file);

export const isGallery = (file) => /(?:^|\/)gallery(?:\/.*|-[^/]+)?\.[cm]?[jt]sx?$/u.test(file);

const wrappers = new Set([
  'TSAsExpression',
  'TSSatisfiesExpression',
  'TSNonNullExpression',
  'ParenthesizedExpression',
]);
const classAttributes = new Set(['className', 'class']);
const classHelpers = new Set(['cn', 'clsx', 'cx', 'cva', 'tv', 'twMerge', 'twJoin']);
const skippedKeys = new Set(['parent', 'loc', 'range', 'start', 'end']);

export function unwrap(node) {
  let current = node;
  while (current && wrappers.has(current.type)) {
    current = current.expression;
  }
  return current;
}

export function staticText(node) {
  const held = unwrap(node);
  if (held?.type === 'Literal' && typeof held.value === 'string') {
    return held.value;
  }
  if (held?.type === 'TemplateLiteral' && held.expressions.length === 0) {
    return held.quasis.map((quasi) => quasi.value.cooked ?? '').join('');
  }
  return null;
}

export function keyOf(property) {
  if (property?.type !== 'Property' || property.computed) {
    return null;
  }
  return property.key.type === 'Identifier' ? property.key.name : String(property.key.value);
}

export function propVal(object, name) {
  const held = unwrap(object);
  if (held?.type !== 'ObjectExpression') {
    return;
  }
  return held.properties.find((property) => keyOf(property) === name)?.value;
}

export function collectStrings(node, found = [], includeTemplates = false) {
  const held = unwrap(node);
  if (!held || typeof held !== 'object') {
    return found;
  }
  if (Array.isArray(held)) {
    for (const item of held) {
      collectStrings(item, found, includeTemplates);
    }
    return found;
  }
  const text = staticText(held);
  if (text !== null) {
    found.push({ node: held, text });
    return found;
  }
  if (includeTemplates && held.type === 'TemplateElement') {
    found.push({ node: held, text: held.value.cooked ?? held.value.raw });
    return found;
  }
  if (held.type === 'ConditionalExpression') {
    collectStrings(held.consequent, found, includeTemplates);
    collectStrings(held.alternate, found, includeTemplates);
  } else if (held.type === 'LogicalExpression') {
    if (held.operator !== '&&') {
      collectStrings(held.left, found, includeTemplates);
    }
    collectStrings(held.right, found, includeTemplates);
  } else if (held.type === 'ArrayExpression') {
    for (const item of held.elements ?? []) {
      collectStrings(item, found, includeTemplates);
    }
  } else if (includeTemplates) {
    for (const [key, value] of Object.entries(held)) {
      if (!skippedKeys.has(key)) {
        collectStrings(value, found, true);
      }
    }
  }
  return found;
}

export function splitClass(token) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (const char of token) {
    if (char === '[' || char === '(') {
      depth += 1;
    } else if (char === ']' || char === ')') {
      depth -= 1;
    }
    if (char === ':' && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  return { variants: parts, utility: current.replaceAll(/^!|!$/gu, '').replace(/^-/u, '') };
}

export function classVisitors(checkString, checkGroup) {
  const seen = new WeakSet();
  const visitStrings = (target) => {
    const direct = [];
    for (const item of collectStrings(target, [], true)) {
      if (!seen.has(item.node)) {
        seen.add(item.node);
        checkString?.(item);
        direct.push(item);
      }
    }
    if (direct.length > 0) {
      checkGroup?.(direct);
    }
  };
  return {
    JSXAttribute(node) {
      if (node.name.type === 'JSXIdentifier' && classAttributes.has(node.name.name)) {
        visitStrings(node.value);
      }
    },
    Property(node) {
      if (classAttributes.has(keyOf(node))) {
        visitStrings(node.value);
      }
    },
    CallExpression(node) {
      const { callee } = node;
      const isHelper = callee.type === 'Identifier' && classHelpers.has(callee.name);
      const isClassMethod =
        callee.type === 'MemberExpression' &&
        !callee.computed &&
        callee.property.type === 'Identifier' &&
        callee.property.name === 'class';
      if (!isHelper && !isClassMethod) {
        return;
      }
      if (!checkGroup) {
        visitStrings(node.arguments);
        return;
      }
      const direct = [];
      for (const arg of node.arguments) {
        const text = staticText(arg);
        if (text !== null && !seen.has(arg)) {
          seen.add(arg);
          checkString?.({ node: arg, text });
          direct.push({ node: arg, text });
        } else {
          visitStrings(arg);
        }
      }
      if (direct.length > 0) {
        checkGroup(direct);
      }
    },
  };
}

function readObjectAttrs(object, attrs) {
  const held = unwrap(object);
  if (held?.type !== 'ObjectExpression') {
    return false;
  }
  let hasSpread = false;
  for (const property of held.properties) {
    if (property.type === 'SpreadElement') {
      hasSpread = true;
      continue;
    }
    const key = keyOf(property);
    if (key !== null) {
      attrs.set(key, property.value);
    }
  }
  return hasSpread;
}

function rootInfoOf(node) {
  if (
    node?.type === 'MemberExpression' &&
    !node.computed &&
    node.object.type === 'Identifier' &&
    node.object.name === 'h'
  ) {
    return { rootTag: node.property.name, rootComp: null, rootOpts: null };
  }
  if (node?.type === 'CallExpression') {
    let rootComp = null;
    if (node.callee.type === 'Identifier') {
      rootComp = node.callee.name;
    } else if (node.callee.type === 'MemberExpression' && !node.callee.computed) {
      rootComp = node.callee.property.name;
    }
    return { rootTag: null, rootComp, rootOpts: unwrap(node.arguments[1]) };
  }
  return { rootTag: null, rootComp: null, rootOpts: null };
}

function collectRootOptions(rootOpts, state) {
  if (rootOpts?.type !== 'ObjectExpression') {
    return;
  }
  if (rootOpts.properties.some((property) => property.type === 'SpreadElement')) {
    state.hasSpread = true;
  }
  if (readObjectAttrs(propVal(rootOpts, 'attrs'), state.attrs)) {
    state.hasSpread = true;
  }
  if (readObjectAttrs(propVal(rootOpts, 'props'), state.attrs)) {
    state.hasSpread = true;
  }
  for (const key of ['className', 'class']) {
    const val = propVal(rootOpts, key);
    if (val) {
      collectStrings(val, state.classes);
    }
  }
  const optChildren = unwrap(propVal(rootOpts, 'children'));
  if (optChildren?.type === 'ArrayExpression') {
    state.childrenArgs.push(...optChildren.elements.filter(Boolean));
  } else if (optChildren) {
    state.childrenArgs.push(optChildren);
  }
}

function collectChainCall(method, call, state) {
  if (method === 'attr' || method === 'prop') {
    const key = staticText(call.arguments[0]);
    if (key !== null) {
      state.attrs.set(key, call.arguments[1]);
    }
  } else if (method === 'attrs' || method === 'props') {
    if (readObjectAttrs(call.arguments[0], state.attrs)) {
      state.hasSpread = true;
    }
  } else if (method === 'class') {
    for (const arg of call.arguments) {
      collectStrings(arg, state.classes);
    }
  } else if (method === 'children') {
    state.childrenArgs.push(...call.arguments);
  } else if (method === 'id' && call.arguments[0]) {
    state.attrs.set('id', call.arguments[0]);
  }
}

export function isOutermostChainCall(node) {
  const { parent } = node;
  return !(
    parent?.type === 'MemberExpression' &&
    parent.object === node &&
    !parent.computed &&
    parent.parent?.type === 'CallExpression' &&
    parent.parent.callee === parent &&
    !/^[A-Z]/u.test(parent.property.name)
  );
}

export function walkChain(outerCall) {
  const calls = [];
  let current = outerCall;
  while (
    current?.type === 'CallExpression' &&
    current.callee.type === 'MemberExpression' &&
    !current.callee.computed &&
    !/^[A-Z]/u.test(current.callee.property.name)
  ) {
    calls.push({ method: current.callee.property.name, call: current });
    current = current.callee.object;
  }
  calls.reverse();

  const info = rootInfoOf(current);
  const state = { attrs: new Map(), classes: [], childrenArgs: [], hasSpread: false };
  collectRootOptions(info.rootOpts, state);
  for (const { method, call } of calls) {
    collectChainCall(method, call, state);
  }
  return { outer: outerCall, root: current, ...info, ...state, calls };
}
