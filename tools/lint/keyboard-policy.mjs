/**
 * Enforces that every file handling keyboard events (`onKeyDown`, `onKeyUp`,
 * `onKeyPress`, `addEventListener('keydown'|'keyup'|'keypress', ...)`, or
 * `.on('keydown'|'keyup'|'keypress', ...)`) is declared in
 * `packages/design-system/contract/keyboard-handlers.ts`.
 *
 * A plugin imports no other repository file because Node loads oxlint plugins
 * directly without TypeScript path aliases. See docs/principles/index.md.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const registryFile = 'packages/design-system/contract/keyboard-handlers.ts';
const propNames = new Set(['onKeyDown', 'onKeyPress', 'onKeyUp']);
const eventNames = new Set(['keydown', 'keypress', 'keyup']);
const listenerMethods = new Set(['addEventListener', 'on']);
const fileLiteral = /['"]((?:apps|features|packages)\/[^'"]+\.tsx?)['"]/gu;
const checkedRoots = /^(?:apps|features|packages)\//u;
const skippedFile = /(?:^|\/)(?:test|testing)\/|\.(?:test|spec|pw|journey|d)\.[cm]?[jt]sx?$/u;

const roots = new Map();
function repositoryOf(file) {
  const folder = path.dirname(file);
  if (!roots.has(folder)) {
    const manifest = path.join(folder, 'package.json');
    const isRoot =
      existsSync(manifest) && JSON.parse(readFileSync(manifest, 'utf-8')).workspaces !== undefined;
    const parent = path.dirname(folder);
    roots.set(folder, isRoot || parent === folder ? folder : repositoryOf(folder));
  }
  return roots.get(folder);
}

const declaredCache = new Map();
function declaredHandlers(repoRoot) {
  if (!declaredCache.has(repoRoot)) {
    const file = path.join(repoRoot, registryFile);
    const entries = new Set();
    if (existsSync(file)) {
      const source = readFileSync(file, 'utf-8');
      for (const match of source.matchAll(fileLiteral)) {
        entries.add(match[1]);
      }
    }
    declaredCache.set(repoRoot, entries);
  }
  return declaredCache.get(repoRoot);
}

function staticEventName(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') {
    return node.value.toLowerCase();
  }
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis
      .map((quasi) => quasi.value.cooked)
      .join('')
      .toLowerCase();
  }
  return null;
}

function memberName(node) {
  if (!node.computed) {
    return node.property.name;
  }
  return staticEventName(node.property);
}

const handlerRegistry = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      undeclared:
        '`{{kind}}` handles keyboard input outside the shortcut registry. Route app actions through `dispatchShortcut` or declare this widget in `packages/design-system/contract/keyboard-handlers.ts`. See docs/principles/index.md.',
    },
  },
  create(context) {
    const filename = path.resolve(context.filename ?? context.getFilename());
    const repoRoot = repositoryOf(filename);
    const file = path.relative(repoRoot, filename).split(path.sep).join('/');
    if (
      !checkedRoots.test(file) ||
      skippedFile.test(file) ||
      file === registryFile ||
      declaredHandlers(repoRoot).has(file)
    ) {
      return {};
    }
    const report = (node, kind) =>
      context.report({ node, messageId: 'undeclared', data: { kind } });
    return {
      JSXAttribute(node) {
        if (node.name?.type === 'JSXIdentifier' && propNames.has(node.name.name)) {
          report(node, node.name.name);
        }
      },
      Property(node) {
        const key = node.computed ? null : (node.key.name ?? node.key.value);
        if (typeof key === 'string' && propNames.has(key)) {
          report(node, key);
        }
      },
      MemberExpression(node) {
        const name = node.computed ? null : node.property.name;
        if (typeof name === 'string' && propNames.has(name)) {
          report(node, name);
        }
      },
      CallExpression(node) {
        const { callee } = node;
        let method = null;
        if (callee.type === 'Identifier') {
          method = callee.name;
        } else if (callee.type === 'MemberExpression') {
          method = memberName(callee);
        }
        const event = staticEventName(node.arguments[0]);
        if (event && eventNames.has(event) && method && listenerMethods.has(method)) {
          report(node, `${method}('${event}')`);
        }
      },
    };
  },
};

export default {
  meta: { name: 'repo-keyboard' },
  rules: {
    'handler-registry': handlerRegistry,
  },
};
