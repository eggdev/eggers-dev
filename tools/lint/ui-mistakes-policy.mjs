/**
 * The common UI mistakes that a machine can see in product code, from
 * DESIGN.md#common-ui-mistakes and the voice rules of docs/design/ux.md. Each
 * rule reads the Effect UI call style of the repository: a component call
 * such as `Button(h, { label })`, and an element chain such as
 * `h.p.attr('role', 'status').children('Loading…')`.
 *
 * - `no-loading-text`: a loading state written as plain text.
 * - `placeholder-label`: a field whose only label is its placeholder.
 * - `icon-button-name`: an `IconButton` with no accessible name of its own.
 * - `control-label`: a `Switch` or `Checkbox` named only by `aria-label` in a
 *   row that shows a title.
 * - `vague-action-label`: a button with a label that omits the result of the action.
 *
 * The design system, its gallery demos and tests are exempt. Old findings wait
 * in `.clutch/design-baseline.json`, by file, rule and text, as the design
 * lint's do, and tools/check-design-system.ts lowers their counts.
 * See docs/contributing/setup/lint-rules.md#common-ui-mistakes.
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { classVisitors, isTestFile, splitClass, unwrap } from './effect-ui-ast.mjs';

/**
 * A loading state in words: "Loading", "Fetching", "Please wait", or an `-ing`
 * verb that ends in an ellipsis, such as "Saving…". "Nothing here yet…" is no verb,
 * and "Loading failed" is an error.
 */
const loadingText =
  /^(?!.*\b(?:fail|error|could ?n[o']t|cannot))\s*(?:(?:loading|fetching|please wait)\b|(?!(?:some|no|any|every)thing\b)\p{L}+ing\b.*(?:…|\.\.\.)\s*$)/iu;
/** Labels that say nothing about the result of the action. */
const vagueLabels = new Set([
  'ok',
  'okay',
  'submit',
  'yes',
  'done',
  'check',
  'add',
  'delete',
  'copy',
  'refresh',
  'expand',
  'collapse',
]);
/** The attributes that name an element with text that no one sees, on the web and on native. */
const hiddenNames = new Set(['aria-label', 'accessibilityLabel']);
/** The attributes that point at a visible label. */
const labelledBy = new Set(['aria-labelledby', 'accessibilityLabelledBy', 'id', 'nativeID']);
/** The attributes that name an element for a screen reader. */
const nameAttributes = new Set([...hiddenNames, 'aria-labelledby', 'accessibilityLabelledBy']);

/** The text of a string literal or a template literal with no expressions, or null. */
function staticText(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') {
    return node.value;
  }
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis.map((quasi) => quasi.value.cooked).join('');
  }
  return null;
}

/** The name of an object property's key: `label` for `label:` and `'aria-label':`, or null. */
const keyOf = (property) =>
  property.type === 'Property' && !property.computed
    ? (property.key.name ?? property.key.value ?? null)
    : null;

/** The value of the property `name` in an object expression, or undefined. */
const propertyValue = (object, name) =>
  object?.type === 'ObjectExpression'
    ? object.properties.find((property) => keyOf(property) === name)?.value
    : undefined;

/** The method that a call names: `children` for `x.children(...)`, or null. */
const methodOf = (call) =>
  call?.type === 'CallExpression' &&
  call.callee.type === 'MemberExpression' &&
  !call.callee.computed
    ? call.callee.property.name
    : null;

/** The component that a call names: `Button` for `Button(h, ...)` and `ui.Button(h, ...)`, or null. */
function componentOf(call) {
  if (call?.type !== 'CallExpression') {
    return null;
  }
  const { callee } = call;
  if (callee.type === 'Identifier') {
    return callee.name;
  }
  return callee.type === 'MemberExpression' && !callee.computed ? callee.property.name : null;
}

/** The options object of a component call: its second argument, `Button(h, { ... })`. */
const optionsOf = (call) => unwrap(call.arguments[1]);

/**
 * The calls chained on `node`, outward: `.attr(...)` then `.children(...)`
 * for `IconButton(h).attr(...).children(...)`.
 */
function chainOf(node) {
  const calls = [];
  let current = node;
  while (current.parent?.type === 'MemberExpression' && current.parent.object === current) {
    const call = current.parent.parent;
    if (call?.type !== 'CallExpression' || call.callee !== current.parent) {
      break;
    }
    calls.push(call);
    current = call;
  }
  return { calls, outer: current };
}

/** Whether a call looks like a component call: passes `h` first or has a PascalCase callee. */
const isComponentCall = (call) => {
  if (call?.type !== 'CallExpression') {
    return false;
  }
  if (call.arguments[0]?.type === 'Identifier' && call.arguments[0].name === 'h') {
    return true;
  }
  return /^[A-Z]/u.test(componentOf(call) ?? '');
};

/** The calls of a chain, inward from its outer end: each callee object that is a call. */
function innerCalls(node) {
  const calls = [];
  let current = node;
  // A namespaced component call, `ui.input(h, ...)` or `ui.Input(h, ...)`, is the root of its chain.
  while (
    methodOf(current) !== null &&
    !/^[A-Z]/u.test(methodOf(current)) &&
    !(current.callee.object.name === 'h' && methodOf(current) === 'button') &&
    !(
      current.callee.object.type === 'Identifier' &&
      current.callee.object.name !== 'h' &&
      current.arguments[0]?.type === 'Identifier' &&
      current.arguments[0].name === 'h'
    )
  ) {
    calls.push(current);
    current = current.callee.object;
  }
  return { calls, root: current };
}

/** Whether a chain sets one of `names` with `.attr(name, ...)`, `.prop(name, ...)` or `.attrs({ name })`. */
function setsAttribute(calls, names) {
  return calls.some((call) => {
    const method = methodOf(call);
    if (method === 'attr' || method === 'prop') {
      return names.has(staticText(call.arguments[0]) ?? '');
    }
    return (
      method === 'attrs' &&
      call.arguments[0]?.type === 'ObjectExpression' &&
      call.arguments[0].properties.some((property) => names.has(keyOf(property) ?? ''))
    );
  });
}

/**
 * Whether a component's options give it a name: one of `keys`, a spread, or
 * `attrs` with one of `names`. Options that are not an object literal count
 * as `unknown`.
 */
function namedBy(options, keys, names, unknown = false) {
  if (options?.type !== 'ObjectExpression') {
    return options === undefined ? false : unknown;
  }
  const attrs = propertyValue(options, 'attrs');
  return (
    options.properties.some((property) => property.type === 'SpreadElement') ||
    keys.some((key) => propertyValue(options, key) !== undefined) ||
    [...names].some((name) => propertyValue(attrs, name) !== undefined)
  );
}
/** Options tied to a visible label: `label`, `id`, or `attrs` that point at one. */
const labelledOptions = (options) => namedBy(options, ['label', 'id'], labelledBy);

/** Nodes that pass one value through: a ternary branch, an `&&` operand, an array item, a cast. */
const passThrough = new Set([
  'ConditionalExpression',
  'LogicalExpression',
  'ArrayExpression',
  'SpreadElement',
  'TSAsExpression',
  'TSNonNullExpression',
  'ParenthesizedExpression',
]);

/** The call whose argument `node` is, through ternaries, `&&` and arrays, or null. */
function argumentOf(node) {
  let current = node;
  while (passThrough.has(current.parent?.type)) {
    if (current.parent.type === 'ConditionalExpression' && current.parent.test === current) {
      return null;
    }
    current = current.parent;
  }
  const call = current.parent;
  return call?.type === 'CallExpression' && call.arguments.includes(current) ? call : null;
}

/**
 * Whether `node` sits where a visible label names it: the `children` of a
 * `Field`, the control of a form field part (`part.control(...)`, which its
 * `part.label()` names), or the children of an `h.label` or a `Label`.
 */
function insideLabel(node) {
  if (methodOf(argumentOf(node)) === 'control') {
    return true;
  }
  for (let current = node.parent; current; current = current.parent) {
    if (current.type === 'Property' && keyOf(current) === 'children') {
      const call = current.parent?.parent;
      if (
        call?.type === 'CallExpression' &&
        (componentOf(call) === 'field' || componentOf(call) === 'Field')
      ) {
        return true;
      }
    }
    if (current.type === 'CallExpression' && methodOf(current) === 'children') {
      const { root } = innerCalls(current.callee.object);
      const element = root?.type === 'MemberExpression' ? root.property.name : null;
      const component = componentOf(root);
      if (element === 'label' || component === 'label' || component === 'Label') {
        return true;
      }
    }
  }
  return false;
}

/**
 * Files that may break these rules: the design system, which defines the
 * components, its gallery demos, which show each prop, and tests.
 */
export function isExempt(file) {
  return (
    file.startsWith('packages/design-system/') ||
    /^apps\/[^/]+\/src\/gallery(?:-[^/]+)?\.[cm]?[jt]sx?$/u.test(file) ||
    isTestFile(file)
  );
}

const roots = new Map();
/** The repository that holds a file. See `repositoryOf` in `component-policy.mjs`. */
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

/** The text of a finding as the baseline keys it: each run of whitespace reads as one space. */
const baselineText = (text) => text.replaceAll(/\s+/gu, ' ').trim();

const baselines = new Map();
/** The old findings of a repository, by file, rule and text, read once a run. */
function baselineOf(repositoryRoot) {
  if (!baselines.has(repositoryRoot)) {
    const file = path.join(repositoryRoot, '.clutch/design-baseline.json');
    baselines.set(
      repositoryRoot,
      existsSync(file) ? (JSON.parse(readFileSync(file, 'utf-8')).findings ?? {}) : {},
    );
  }
  return baselines.get(repositoryRoot);
}

/**
 * A rule that skips exempt files, and otherwise runs `visitors` with a
 * reporter that leaves out each finding the baseline still counts, by the
 * source text of its node. `REPO_LINT_ALL=1` reports every finding, so
 * tools/check-design-system.ts can count them.
 */
function productRule(name, messages, visitors) {
  return {
    meta: { type: 'problem', schema: [], messages },
    create(context) {
      const filename = path.resolve(context.filename ?? context.getFilename());
      const repositoryRoot = repositoryOf(filename);
      const file = path.relative(repositoryRoot, filename).split(path.sep).join('/');
      if (isExempt(file)) {
        return {};
      }
      const allowed =
        process.env.REPO_LINT_ALL === '1'
          ? {}
          : (baselineOf(repositoryRoot)[file]?.[`repo-ui/${name}`] ?? {});
      const seen = new Map();
      const report = (descriptor) => {
        const { range } = descriptor.node;
        const key = baselineText(context.sourceCode.text.slice(range[0], range[1]));
        const count = (seen.get(key) ?? 0) + 1;
        seen.set(key, count);
        if (count > (allowed[key] ?? 0)) {
          context.report(descriptor);
        }
      };
      return visitors({ report, file });
    },
  };
}

/** Whether an element chain hides its text from sight: `.class('sr-only')`. */
const screenReaderOnly = (call) =>
  innerCalls(call).calls.some(
    (each) =>
      methodOf(each) === 'class' &&
      /(?:^|\s)sr-only(?:\s|$)/u.test(staticText(each.arguments[0]) ?? ''),
  );

const noLoadingText = productRule(
  'no-loading-text',
  {
    text: '`{{text}}` shows loading as plain text, so the layout jumps when the content arrives. Use `Skeleton` in the shape of the content, or `LoadingState`, because a loading state holds the space of what it waits for. See DESIGN.md#common-ui-mistakes.',
  },
  (context) => {
    const check = (node, text) => {
      if (!loadingText.test(text)) {
        return;
      }
      const call = argumentOf(node);
      if (call && methodOf(call) === 'children' && !screenReaderOnly(call)) {
        context.report({ node, messageId: 'text', data: { text: text.trim() } });
      }
    };
    return {
      Literal(node) {
        if (typeof node.value === 'string') {
          check(node, node.value);
        }
      },
      TemplateLiteral(node) {
        const text = staticText(node);
        if (text !== null) {
          check(node, text);
        }
      },
      JSXText(node) {
        if (loadingText.test(node.value)) {
          context.report({ node, messageId: 'text', data: { text: node.value.trim() } });
        }
      },
    };
  },
);

const placeholderLabel = productRule(
  'placeholder-label',
  {
    placeholder:
      'This field has a placeholder and no visible label. Use `Field` with a visible `label` around it, because a placeholder disappears on the first keystroke and a screen reader may not announce it. See DESIGN.md#load-bearing-rules.',
  },
  (context) => {
    const report = (node) => context.report({ node, messageId: 'placeholder' });
    /** An element chain: `Input(h).attr('placeholder', 'Email')`. */
    const checkChain = (node) => {
      const { calls, root } = innerCalls(node);
      const { calls: outer, outer: whole } = chainOf(node);
      const chain = [...calls, ...outer];
      const named =
        setsAttribute(chain, labelledBy) ||
        chain.some((call) => methodOf(call) === 'id') ||
        (root?.type === 'CallExpression' && labelledOptions(optionsOf(root)));
      if (!named && !insideLabel(whole)) {
        report(node);
      }
    };
    /** A component call: `DatePicker(h, { placeholder: 'Pick a date' })`, or `attrs: { placeholder }`. */
    const checkOptions = (node, options) => {
      const attrs = propertyValue(options, 'attrs');
      const placeholder =
        propertyValue(options, 'placeholder') ?? propertyValue(attrs, 'placeholder');
      // A search field names itself with its icon, and an image placeholder is no text.
      if (placeholder === undefined || /search|image|img|avatar/iu.test(componentOf(node))) {
        return;
      }
      if (!labelledOptions(options) && !insideLabel(chainOf(node).outer)) {
        report(placeholder);
      }
    };
    return {
      CallExpression(node) {
        const method = methodOf(node);
        if (
          (method === 'attr' || method === 'prop') &&
          staticText(node.arguments[0]) === 'placeholder'
        ) {
          checkChain(node);
        } else if (isComponentCall(node) && optionsOf(node)?.type === 'ObjectExpression') {
          checkOptions(node, optionsOf(node));
        }
      },
    };
  },
);

const iconButtonName = productRule(
  'icon-button-name',
  {
    name: '`iconButton` has no accessible name of its own. Pass `ariaLabel`, because a tooltip only repeats the name, and a touch screen or a screen reader never shows it. See DESIGN.md#common-ui-mistakes.',
  },
  (context) => ({
    CallExpression(node) {
      const component = componentOf(node);
      if (component !== 'iconButton' && component !== 'IconButton') {
        return;
      }
      const { calls } = chainOf(node);
      const named =
        namedBy(optionsOf(node), ['ariaLabel'], nameAttributes, true) ||
        setsAttribute(calls, nameAttributes) ||
        calls.some(
          (call) =>
            methodOf(call) === 'children' &&
            call.arguments.some((argument) => staticText(argument)?.trim()),
        );
      if (!named) {
        context.report({ node, messageId: 'name' });
      }
    },
  }),
);

/** Whether `outer` holds `inner`, by their source ranges. */
const containsRange = (outer, inner) =>
  outer.range[0] <= inner.range[0] && inner.range[1] <= outer.range[1];

/** Whether `node` holds visible text: a string child, or a `title` or `label` option. */
function showsText(node) {
  if (!node || typeof node !== 'object') {
    return false;
  }
  if (node.type === 'CallExpression') {
    const options = componentOf(node) === null ? undefined : optionsOf(node);
    return (
      (methodOf(node) === 'children' && node.arguments.some((item) => staticText(item)?.trim())) ||
      ['title', 'label'].some((key) => staticText(propertyValue(options, key))) ||
      [node.callee, ...node.arguments].some((child) => showsText(child))
    );
  }
  if (node.type === 'MemberExpression') {
    return showsText(node.object);
  }
  if (passThrough.has(node.type)) {
    return [
      node.consequent,
      node.alternate,
      node.right,
      node.argument,
      node.expression,
      ...(node.elements ?? []),
    ].some((child) => showsText(child));
  }
  return false;
}

const controlLabel = productRule(
  'control-label',
  {
    label:
      '`{{component}}` takes its name only from `aria-label`, and its row shows a title. Use `aria-labelledby` with the id of that title, or pass the title as `label`, so the name a screen reader speaks matches the text on screen. See DESIGN.md#common-ui-mistakes.',
  },
  (context) => ({
    CallExpression(node) {
      const component = componentOf(node);
      if (
        component !== 'switchControl' &&
        component !== 'Switch' &&
        component !== 'checkbox' &&
        component !== 'Checkbox'
      ) {
        return;
      }
      const options = optionsOf(node);
      const attrs = propertyValue(options, 'attrs');
      const { calls, outer } = chainOf(node);
      const ariaLabel =
        [...hiddenNames].some((name) => propertyValue(attrs, name) !== undefined) ||
        setsAttribute(calls, hiddenNames);
      // An `id` lets a `Label` with `htmlFor` name the control.
      const associated = labelledOptions(options) || setsAttribute(calls, labelledBy);
      const row = argumentOf(outer);
      const siblings = row && methodOf(row) === 'children' ? row.arguments : [];
      if (
        ariaLabel &&
        !associated &&
        siblings.some((sibling) => !containsRange(sibling, outer) && showsText(sibling))
      ) {
        context.report({ node, messageId: 'label', data: { component } });
      }
    },
  }),
);

const isButton = (name) => name === 'button' || name?.endsWith('Button');

const vagueActionLabel = productRule(
  'vague-action-label',
  {
    vague:
      'The button label "{{label}}" says nothing about what happens. Use a verb that names the result, such as "Save note" or "Invite member", because a person decides from the label alone. See docs/design/ux.md#voice-and-copy.',
  },
  ({ report }) => {
    const check = (node) => {
      const label = staticText(unwrap(node))?.trim();
      if (label && vagueLabels.has(label.replace(/[.!?]+$/u, '').toLowerCase())) {
        report({ node, messageId: 'vague', data: { label } });
      }
    };
    return {
      CallExpression(node) {
        if (isButton(componentOf(node))) {
          check(propertyValue(optionsOf(node), 'label'));
        }
        if (methodOf(node) === 'children') {
          const { root } = innerCalls(node);
          if (isButton(componentOf(root) ?? root?.property?.name)) {
            for (const child of node.arguments) {
              check(child);
            }
          }
        }
      },
    };
  },
);

const separators = / [·|•] /u;
const htmlTitle = /<title\b[^>]*>[^]*?<\/title\s*>/giu;
const splitMethods = new Set(['split', 'replace', 'replaceAll', 'match', 'matchAll', 'search']);
const titleMethods = new Set(['title', 'titleTemplate']);
const syntaxWithoutCopy = new Set([
  'TSLiteralType',
  'ImportDeclaration',
  'ExportAllDeclaration',
  'ImportExpression',
]);

function isTitleAssignment(node, value) {
  return (
    node.type === 'AssignmentExpression' &&
    node.right === value &&
    node.left.type === 'MemberExpression' &&
    node.left.object.name === 'document' &&
    (node.left.computed ? staticText(node.left.property) : node.left.property.name) === 'title'
  );
}

function isTitleCall(call, method) {
  if (titleMethods.has(method) && call.callee.object.name === 'Head') {
    return true;
  }
  const tag = method === 'children' ? innerCalls(call).root : null;
  return tag?.object?.name === 'h' && tag.property?.name === 'title';
}

/** Ignore page titles and strings that serve as a delimiter, pattern, or module specifier. */
function isNonDisplayText(node) {
  for (let current = node; current.parent; current = current.parent) {
    const { parent } = current;
    if (
      syntaxWithoutCopy.has(parent.type) ||
      (parent.type === 'ExportNamedDeclaration' && parent.source === current) ||
      (parent.type === 'JSXElement' && parent.openingElement.name.name === 'title') ||
      isTitleAssignment(parent, current)
    ) {
      return true;
    }
    if (parent.type === 'CallExpression') {
      const method = methodOf(parent);
      if (
        isTitleCall(parent, method) ||
        (parent.arguments[0] === current && splitMethods.has(method))
      ) {
        return true;
      }
    }
    if (
      (parent.type === 'CallExpression' || parent.type === 'NewExpression') &&
      parent.callee.name === 'RegExp'
    ) {
      return true;
    }
  }
  return false;
}

const noSeparatorJoin = productRule(
  'no-separator-join',
  {
    separator:
      'This copy uses a separator glyph between values. Use separate elements with spacing or labels, so each value can wrap and be read on its own.',
  },
  ({ report, file }) => {
    if (/(?:^|\/)resume-export-[^/]+\.ts$/u.test(file)) {
      return {};
    }
    const check = (node, text) => {
      if (separators.test(text.replaceAll(htmlTitle, '')) && !isNonDisplayText(node)) {
        report({ node, messageId: 'separator' });
      }
    };
    return {
      Literal(node) {
        if (typeof node.value === 'string') {
          check(node, node.value);
        }
      },
      TemplateLiteral(node) {
        check(node, node.quasis.map((quasi) => quasi.value.cooked ?? quasi.value.raw).join('{}'));
      },
      JSXText(node) {
        check(node, node.value);
      },
    };
  },
);

const noUppercaseText = productRule(
  'no-uppercase-text',
  {
    uppercase:
      'This style forces uppercase text. Use sentence case, because the original letter shapes make labels easier to scan.',
  },
  ({ report }) => {
    const flag = (node) => report({ node, messageId: 'uppercase' });
    const classes = classVisitors(({ node, text }) => {
      if (text.split(/\s+/u).some((token) => splitClass(token).utility === 'uppercase')) {
        flag(node);
      }
    });
    return {
      ...classes,
      Property(node) {
        classes.Property(node);
        if (keyOf(node) === 'textTransform' && staticText(node.value) === 'uppercase') {
          flag(node);
        }
      },
    };
  },
);

const noSparklesIcon = productRule(
  'no-sparkles-icon',
  {
    icon: 'This import brings in a sparkles icon. Use an icon that depicts the action, so the symbol conveys what the control does.',
  },
  ({ report }) => ({
    ImportDeclaration(node) {
      if (node.importKind === 'type') {
        return;
      }
      for (const specifier of node.specifiers) {
        const name = specifier.imported?.name ?? specifier.imported?.value ?? specifier.local.name;
        if (specifier.importKind !== 'type' && /^(?:Icon)?Sparkles$/u.test(name)) {
          report({ node: specifier, messageId: 'icon' });
        }
      }
    },
  }),
);

const noInputSublabel = productRule(
  'no-input-sublabel',
  {
    description:
      'This field places a description under the label. Use `tooltip` for secondary help and `error` for a validation message, so people see the guidance where they need it.',
  },
  ({ report }) => ({
    CallExpression(node) {
      if (/^[fF]ield$/u.test(componentOf(node))) {
        const description = propertyValue(optionsOf(node), 'description');
        if (description) {
          report({ node: description, messageId: 'description' });
        }
      }
    },
  }),
);

const isNativeFile = (file) =>
  file.split('/').includes('native') || /\.(?:native|ios|android)\.[cm]?[jt]sx?$/u.test(file);

const keyboardHintProps = new Set(['shortcut', 'kbd']);

const noKeyboardHintsOnNative = productRule(
  'no-keyboard-hints-on-native',
  {
    kbd: 'Desktop keyboard hint `{{name}}` renders on a native screen. Use touch controls without desktop keycaps on native screens, because touch devices have no hardware shortcuts to display. See docs/design/interaction-defaults.md.',
  },
  ({ report, file }) => {
    if (!isNativeFile(file)) {
      return {};
    }
    return {
      ImportDeclaration(node) {
        if (
          node.importKind !== 'type' &&
          typeof node.source.value === 'string' &&
          /\/ui\/(?:web|native)\/kbd$/u.test(node.source.value)
        ) {
          report({ node: node.source, messageId: 'kbd', data: { name: 'Kbd' } });
        }
      },
      CallExpression(node) {
        const component = componentOf(node);
        if (component === 'Kbd' || component === 'kbd') {
          report({ node, messageId: 'kbd', data: { name: 'Kbd' } });
          return;
        }
        const options = optionsOf(node);
        if (options?.type !== 'ObjectExpression') {
          return;
        }
        for (const prop of options.properties) {
          const name = keyOf(prop);
          if (name && keyboardHintProps.has(name)) {
            report({ node: prop, messageId: 'kbd', data: { name } });
          }
        }
      },
    };
  },
);

export default {
  meta: { name: 'repo-ui' },
  rules: {
    'no-loading-text': noLoadingText,
    'placeholder-label': placeholderLabel,
    'icon-button-name': iconButtonName,
    'control-label': controlLabel,
    'vague-action-label': vagueActionLabel,
    'no-separator-join': noSeparatorJoin,
    'no-uppercase-text': noUppercaseText,
    'no-sparkles-icon': noSparklesIcon,
    'no-input-sublabel': noInputSublabel,
    'no-keyboard-hints-on-native': noKeyboardHintsOnNative,
  },
};
