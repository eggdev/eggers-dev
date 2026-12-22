/**
 * The React lint. Effect UI renders the web app and the iOS app, so no file
 * imports React or a package built on it. The ban reads every way to name a
 * module: a value, type or side-effect import, a re-export, `import()`,
 * `require()` and a type that imports a module. The `reactNative` option lists
 * the native host files, from the repository root, that may import
 * `react-native`. See docs/contributing/setup/lint-rules.md#react.
 */
import path from 'node:path';

/** Packages built on React. A subpath, such as `react/jsx-runtime`, is banned too. */
export const banned = [
  'react',
  'react-dom',
  'react-native',
  'react-native-web',
  'react-native-css',
  'one',
  'vxrn',
  'nativewind',
];
/** Scopes whose every package is built on React. */
const bannedScopes = ['@rn-primitives/'];

/** The banned package that a specifier names, such as `react` for `react/jsx-runtime`, or null. */
export function bannedPackage(specifier) {
  const scope = bannedScopes.find((prefix) => specifier.startsWith(prefix));
  if (scope) {
    return specifier.split('/').slice(0, 2).join('/');
  }
  return banned.find((name) => specifier === name || specifier.startsWith(`${name}/`)) ?? null;
}

/** The text of a string literal, or of a template literal with no expressions. */
function textOf(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') {
    return node.value;
  }
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? null;
  }
  return null;
}

/** `require(x)`, `require.resolve(x)` and `module.require(x)`. */
function isRequire(callee) {
  if (callee.type === 'Identifier') {
    return callee.name === 'require';
  }
  return (
    callee.type === 'MemberExpression' &&
    !callee.computed &&
    ((callee.object.name === 'require' && callee.property.name === 'resolve') ||
      (callee.object.name === 'module' && callee.property.name === 'require'))
  );
}

const noReact = {
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: { reactNative: { type: 'array', items: { type: 'string' } } },
        additionalProperties: false,
      },
    ],
    messages: {
      react:
        'Effect UI renders the web app and the iOS app, so no file imports `{{name}}`. Write a Component or a view function. See docs/contributing/architecture/client.md.',
      reactNative:
        'Only the native host files in the `reactNative` option of `repo-react/no-react` import `react-native`. Reach a native view through `Native.defineView`, and an Expo module through its native module. See docs/contributing/setup/lint-rules.md#react.',
    },
  },
  create(context) {
    const file = path.relative(context.cwd, context.filename).split(path.sep).join('/');
    const hosts = new Set(context.options[0]?.reactNative);
    const check = (source) => {
      const specifier = textOf(source);
      const name = specifier === null ? null : bannedPackage(specifier);
      if (name === 'react-native' && hosts.has(file)) {
        return;
      }
      if (name !== null) {
        context.report({
          node: source,
          messageId: name === 'react-native' ? 'reactNative' : 'react',
          data: { name },
        });
      }
    };
    return {
      ImportDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
      TSImportType: (node) => check(node.source ?? node.argument?.literal ?? node.argument),
      TSExternalModuleReference: (node) => check(node.expression),
      CallExpression(node) {
        if (isRequire(node.callee)) {
          check(node.arguments[0]);
        }
      },
    };
  },
};

export default {
  meta: { name: 'repo-react' },
  rules: { 'no-react': noReact },
};
