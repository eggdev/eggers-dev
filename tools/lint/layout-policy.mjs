/**
 * The layout lint. A component responds to its container and never reads the
 * width of the window. Only the app shell switches layout on the window
 * width. The `shell` option lists the shell files, from the repository root.
 * See docs/principles/mobile-first.md.
 */
import path from 'node:path';

import { repositoryOf } from './component-policy.mjs';
import { staticText } from './effect-ui-ast.mjs';

/** The global objects that hold the window's fields: `window.innerWidth`, `globalThis.matchMedia`. */
const globals = new Set(['window', 'globalThis', 'self']);
/** Window fields that hold a width. */
const widthFields = new Set(['innerWidth', 'outerWidth']);
/** Fields of `screen` that hold a width. */
const screenFields = new Set(['width', 'availWidth']);

/**
 * Whether a media query reads the width: `width`, `min-width`, `max-width`
 * and the `device-` forms. `(prefers-reduced-motion)` and `(hover: hover)` do
 * not.
 */
export function readsWidth(query) {
  return /(?:^|[^\w-])(?:(?:min|max)-)?(?:device-)?width\b/iu.test(query);
}

/** The name a member expression reads: `innerWidth` for `window.innerWidth` and `window['innerWidth']`, or null. */
function propertyOf(member) {
  if (!member.computed) {
    return member.property.name;
  }
  return staticText(member.property);
}

/** The key names of an object pattern, such as `innerWidth` in `const { innerWidth } = window`. */
function patternKeys(pattern) {
  return pattern.properties
    .filter((item) => item.type === 'Property')
    .map((item) => (item.computed ? staticText(item.key) : (item.key.name ?? item.key.value)));
}

/** Files that may read the window: tests and `testing/` helpers. */
export function isExempt(file) {
  return (
    /(?:^|\/)(?:test|testing)\//u.test(file) ||
    /\.(?:test|spec|pw|journey)\.[cm]?[jt]sx?$/u.test(file)
  );
}

const isCallee = (node) => node.parent?.type === 'CallExpression' && node.parent.callee === node;
/**
 * Whether code gives `node` a local name: `const media = matchMedia` or
 * `view = window`. Lint follows no local name, so each read through it is
 * hidden.
 */
const isAliased = (node) =>
  (node.parent?.type === 'VariableDeclarator' &&
    node.parent.init === node &&
    node.parent.id.type === 'Identifier') ||
  (node.parent?.type === 'AssignmentExpression' && node.parent.right === node);
const isWidthField = (owner, name) =>
  owner === 'screen' ? screenFields.has(name) : widthFields.has(name);

/** Nodes that hold one expression and do not change its value: `window as Window`, `window!`, `(window)`. */
const wrappers = new Set([
  'TSAsExpression',
  'TSNonNullExpression',
  'TSSatisfiesExpression',
  'TSTypeAssertion',
  'ParenthesizedExpression',
]);
/** `node`, or the outermost wrapper around it, so a type cast hides nothing. */
function outermost(node) {
  let current = node;
  while (wrappers.has(current.parent?.type) && current.parent.expression === current) {
    current = current.parent;
  }
  return current;
}
/** Whether code reads a member of `node`, such as `matchMedia.bind`. */
const hasMember = (node) => node.parent?.type === 'MemberExpression' && node.parent.object === node;
/**
 * What code does with a `matchMedia` that is not a call with a query: a
 * local name, or a member such as `.bind`, hides the query from lint.
 */
function mediaUse(reference) {
  const media = outermost(reference);
  if (isCallee(media)) {
    return { call: media.parent };
  }
  return isAliased(media) || hasMember(media) ? { alias: media.parent, name: 'matchMedia' } : null;
}

/**
 * What code reads from the global object `owner` through `node`. Each item is
 * a width field, `{ node, read }`, a call to `matchMedia`, `{ call }`, or a
 * local name for the object or for `matchMedia`, `{ alias, name }`.
 * `window.innerWidth`, `window.screen.width` and `const { innerWidth } = window`
 * each read a width field.
 */
function fieldReads(reference, owner) {
  const node = outermost(reference);
  const { parent } = node;
  if (parent?.type === 'MemberExpression' && parent.object === node) {
    const name = propertyOf(parent);
    if (owner !== 'screen' && name === 'screen') {
      return fieldReads(parent, 'screen');
    }
    if (isWidthField(owner, name)) {
      return [{ node: parent, read: `${owner}.${name}` }];
    }
    if (owner === 'screen' || name !== 'matchMedia') {
      return [];
    }
    const use = mediaUse(parent);
    return use ? [use] : [];
  }
  if (isAliased(node)) {
    return [{ alias: parent, name: owner }];
  }
  if (
    parent?.type === 'VariableDeclarator' &&
    parent.init === node &&
    parent.id.type === 'ObjectPattern'
  ) {
    const keys = patternKeys(parent.id);
    const reads = keys
      .filter((name) => isWidthField(owner, name))
      .map((name) => ({ node: parent, read: `${owner}.${name}` }));
    return owner !== 'screen' && keys.includes('matchMedia')
      ? [...reads, { alias: parent, name: 'matchMedia' }]
      : reads;
  }
  return [];
}

const noViewportReads = {
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: { shell: { type: 'array', items: { type: 'string' } } },
        additionalProperties: false,
      },
    ],
    messages: {
      width:
        '`{{read}}` reads the window width. Use `@container` and container variants such as `@md:`, because a component responds to its container wherever it sits. Only the app shell reads the window width. See docs/principles/mobile-first.md.',
      query:
        '`matchMedia` takes a computed query. Pass the query as a string literal, so lint can tell whether it reads the window width. See docs/principles/mobile-first.md.',
      alias:
        '`{{name}}` under a local name hides what it reads from lint. Read the window through `window`, and call `matchMedia` with a string literal, so lint sees each read. See docs/principles/mobile-first.md.',
    },
  },
  create(context) {
    const filename = path.resolve(context.filename ?? context.getFilename());
    const repositoryRoot = repositoryOf(filename);
    const file = path.relative(repositoryRoot, filename).split(path.sep).join('/');
    const shell = new Set(context.options[0]?.shell);
    if (shell.has(file) || isExempt(file)) {
      return {};
    }
    const report = (node, read) => context.report({ node, messageId: 'width', data: { read } });
    /** Checks a call to `matchMedia`, whose first argument is the query. */
    const checkQuery = (call) => {
      const query = staticText(call.arguments[0]);
      if (query === null) {
        context.report({ node: call, messageId: 'query' });
      } else if (readsWidth(query)) {
        report(call, `matchMedia('${query}')`);
      }
    };
    /** Reports what code reads from a global object, through `node`. */
    const checkObject = (node, owner) => {
      for (const item of fieldReads(node, owner)) {
        if (item.call) {
          checkQuery(item.call);
        } else if (item.alias) {
          context.report({ node: item.alias, messageId: 'alias', data: { name: item.name } });
        } else {
          report(item.node, item.read);
        }
      }
    };
    return {
      'Program:exit'(program) {
        // Only the references that no local name holds: the real globals. A
        // global that the parser knows, such as `globalThis`, has a variable
        // with no definition, so its references are not in `through`.
        const scope = context.sourceCode.getScope(program);
        const references = [
          ...scope.through,
          ...scope.variables
            .filter((variable) => variable.defs.length === 0)
            .flatMap((variable) => variable.references),
        ];
        for (const { identifier } of references) {
          const { name } = identifier;
          if (widthFields.has(name)) {
            report(identifier, name);
          } else if (name === 'matchMedia') {
            const use = mediaUse(identifier);
            if (use?.call) {
              checkQuery(use.call);
            } else if (use) {
              context.report({ node: use.alias, messageId: 'alias', data: { name: use.name } });
            }
          } else if (globals.has(name)) {
            checkObject(identifier, name);
          } else if (name === 'screen') {
            checkObject(identifier, 'screen');
          }
        }
      },
    };
  },
};

const functionBoundary = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
]);

function isCardCall(node) {
  if (node?.type !== 'CallExpression') {
    return false;
  }
  if (node.callee.type === 'Identifier') {
    return node.callee.name === 'Card' || node.callee.name === 'card';
  }
  return (
    node.callee.type === 'MemberExpression' &&
    !node.callee.computed &&
    (node.callee.property.name === 'Card' || node.callee.property.name === 'card')
  );
}

function insideCardCall(call) {
  let previous = call;
  for (let current = call.parent; current; previous = current, current = current.parent) {
    if (functionBoundary.has(current.type)) {
      return false;
    }
    if (current.type === 'CallExpression' && current.callee !== previous) {
      if (isCardCall(current)) {
        return true;
      }
      let base = current.callee;
      while (base?.type === 'MemberExpression') {
        if (isCardCall(base.object)) {
          return true;
        }
        base = base.object?.callee;
      }
    }
  }
  return false;
}

const isGalleryOrSystem = (file) =>
  file.startsWith('packages/design-system/') ||
  /^apps\/[^/]+\/src\/gallery(?:\/.*|-[^/]+)?\.[cm]?[jt]sx?$/u.test(file);

const noNestedCards = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      nested:
        'Nested card inside a card adds competing elevation and borders. Use dividers, inset groups, or flat sections inside a card, so hierarchy stays clear without double borders. See docs/principles/visual-hierarchy.md.',
    },
  },
  create(context) {
    const filename = path.resolve(context.filename ?? context.getFilename());
    const repositoryRoot = repositoryOf(filename);
    const file = path.relative(repositoryRoot, filename).split(path.sep).join('/');
    if (isExempt(file) || isGalleryOrSystem(file)) {
      return {};
    }
    return {
      CallExpression(node) {
        if (isCardCall(node) && insideCardCall(node)) {
          context.report({ node, messageId: 'nested' });
        }
      },
    };
  },
};

export default {
  meta: { name: 'repo-layout' },
  rules: {
    'no-viewport-reads': noViewportReads,
    'no-nested-cards': noNestedCards,
  },
};
