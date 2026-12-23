/**
 * UI craft, motion, typography, and component-boundary rules for Effect UI +
 * Tailwind v4 + StyleX. See docs/contributing/setup/lint-rules.md#craft.
 */
import {
  classVisitors,
  isGallery,
  isTestFile,
  keyOf,
  splitClass,
  staticText,
  unwrap,
} from './effect-ui-ast.mjs';

const scrollMethods = new Set(['scroll', 'scrollBy', 'scrollIntoView', 'scrollTo']);

const reducedMotionScroll = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      scroll:
        'Smooth scroll ignores `prefers-reduced-motion`. Check `matchMedia("(prefers-reduced-motion: reduce)")` or guard `scroll-smooth` with `motion-safe:`.',
    },
  },
  create(context) {
    const filename = (context.filename ?? context.getFilename()).replaceAll('\\', '/');
    if (isTestFile(filename)) {
      return {};
    }
    const calls = [];
    const checkClass = classVisitors(({ node, text }) => {
      for (const token of text.split(/\s+/u).filter(Boolean)) {
        const { variants, utility } = splitClass(token);
        if (
          utility === 'scroll-smooth' &&
          !variants.includes('motion-safe') &&
          !variants.includes('motion-reduce')
        ) {
          context.report({ node, messageId: 'scroll' });
        }
      }
    });
    return {
      ...checkClass,
      CallExpression(node) {
        checkClass.CallExpression(node);
        const { callee } = node;
        if (
          callee.type === 'MemberExpression' &&
          !callee.computed &&
          scrollMethods.has(callee.property.name) &&
          node.arguments[0]?.type === 'ObjectExpression'
        ) {
          const behavior = node.arguments[0].properties.find(
            (property) => keyOf(property) === 'behavior',
          )?.value;
          if (staticText(behavior) === 'smooth') {
            calls.push(behavior);
          }
        }
      },
      'Program:exit'() {
        if (calls.length > 0 && !context.sourceCode.text.includes('prefers-reduced-motion')) {
          for (const node of calls) {
            context.report({ node, messageId: 'scroll' });
          }
        }
      },
    };
  },
};

const disabledVariant = /^(?:group-)?(?:disabled|aria-disabled|data-disabled)$/u;
const activeVariant = /^(?:group-)?active$/u;
const enabledGuard = /^(?:enabled|not-(?:disabled|aria-disabled|data-disabled))$/u;
const pressScale = /^scale-(?!100$)(?:\d+|\[.+\])$/u;
const resetScale = /^scale-(?:100|\[1(?:00%)?\])$/u;

const noPressWhenDisabled = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      press:
        '`{{token}}` still shrinks this control when disabled. Guard it with `enabled:active:scale-*` (or reset with `disabled:scale-100`).',
    },
  },
  create(context) {
    const filename = (context.filename ?? context.getFilename()).replaceAll('\\', '/');
    if (isTestFile(filename)) {
      return {};
    }
    return classVisitors(null, (items) => {
      const tokens = items.flatMap(({ node, text }) =>
        text
          .split(/\s+/u)
          .filter(Boolean)
          .map((token) => ({ node, token, ...splitClass(token) })),
      );
      const hasDisabled = tokens.some(({ variants }) =>
        variants.some((variant) => disabledVariant.test(variant)),
      );
      const hasReset = tokens.some(
        ({ variants, utility }) =>
          variants.some((variant) => disabledVariant.test(variant)) && resetScale.test(utility),
      );
      if (!hasDisabled || hasReset) {
        return;
      }
      for (const { node, token, variants, utility } of tokens) {
        if (
          variants.some((variant) => activeVariant.test(variant)) &&
          !variants.some((variant) => enabledGuard.test(variant)) &&
          pressScale.test(utility)
        ) {
          context.report({ node, messageId: 'press', data: { token } });
        }
      }
    });
  },
};

const screenHeight = /^(min-|max-)?h-screen$/u;

const preferDvh = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      dvh: '`{{token}}` can clip behind mobile browser chrome. Use `{{replacement}}` instead.',
    },
  },
  create(context) {
    const filename = (context.filename ?? context.getFilename()).replaceAll('\\', '/');
    if (isTestFile(filename)) {
      return {};
    }
    return classVisitors(({ node, text }) => {
      for (const token of text.split(/\s+/u).filter(Boolean)) {
        const { variants, utility } = splitClass(token);
        const match = screenHeight.exec(utility);
        if (match) {
          const prefix = variants.length > 0 ? `${variants.join(':')}:` : '';
          context.report({
            node,
            messageId: 'dvh',
            data: { token, replacement: `${prefix}${match[1] ?? ''}h-dvh` },
          });
        }
      }
    });
  },
};

const sizePair = /^(w|h)-(\d+(?:\.\d+)?|\d+\/\d+|full|auto|px|min|max|fit)$/u;

const preferSizeShorthand = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      size: 'Combine `{{width}}` and `{{height}}` into `{{shorthand}}`.',
    },
  },
  create(context) {
    const filename = (context.filename ?? context.getFilename()).replaceAll('\\', '/');
    if (isTestFile(filename)) {
      return {};
    }
    return classVisitors(({ node, text }) => {
      const seen = new Map();
      for (const token of text.split(/\s+/u).filter(Boolean)) {
        const { variants, utility } = splitClass(token);
        const match = sizePair.exec(utility);
        if (!match) {
          continue;
        }
        const prefix = variants.length > 0 ? `${variants.join(':')}:` : '';
        const key = `${prefix}|${match[2]}`;
        const entry = seen.get(key) ?? {};
        entry[match[1]] = token;
        seen.set(key, entry);
        if (entry.w && entry.h) {
          context.report({
            node,
            messageId: 'size',
            data: { width: entry.w, height: entry.h, shorthand: `${prefix}size-${match[2]}` },
          });
          seen.delete(key);
        }
      }
    });
  },
};

const revealOnFocus = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      focus:
        'Control reveals on hover (`{{token}}`) without a keyboard focus counterpart. Add `focus-visible:` or `group-focus-within:`.',
    },
  },
  create(context) {
    const filename = (context.filename ?? context.getFilename()).replaceAll('\\', '/');
    if (isTestFile(filename)) {
      return {};
    }
    return classVisitors(null, (items) => {
      const tokens = items.flatMap(({ node, text }) =>
        text
          .split(/\s+/u)
          .filter(Boolean)
          .map((token) => ({ node, token, ...splitClass(token) })),
      );
      const hidden = tokens.some(
        ({ variants, utility }) =>
          variants.length === 0 && (utility === 'opacity-0' || utility === 'invisible'),
      );
      const hoverReveal = tokens.find(
        ({ variants, utility }) =>
          variants.some((variant) => variant === 'hover' || variant === 'group-hover') &&
          (utility === 'opacity-100' || utility === 'visible'),
      );
      const hasFocus = tokens.some(({ variants }) =>
        variants.some((variant) => variant.includes('focus')),
      );
      if (hidden && hoverReveal && !hasFocus) {
        context.report({
          node: hoverReveal.node,
          messageId: 'focus',
          data: { token: hoverReveal.token },
        });
      }
    });
  },
};

const fontSettingFeature =
  /["'](?:tnum|lnum|onum|pnum|smcp|c2sc|zero|frac|afrc|liga|dlig|ordn)["']/u;

const noLowLevelFontSettings = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      font: 'Use `fontVariantNumeric`, `fontVariantCaps`, or `fontVariantLigatures` instead of low-level `fontFeatureSettings`.',
    },
  },
  create(context) {
    const filename = (context.filename ?? context.getFilename()).replaceAll('\\', '/');
    if (isTestFile(filename)) {
      return {};
    }
    return {
      Property(node) {
        const key = keyOf(node);
        if (key !== 'fontFeatureSettings' && key !== 'font-feature-settings') {
          return;
        }
        const value = staticText(node.value);
        if (value !== null && fontSettingFeature.test(value)) {
          context.report({ node, messageId: 'font' });
        }
      },
    };
  },
};

const typeWrappers = new Set([
  'TSTypeLiteral',
  'TSUnionType',
  'TSIntersectionType',
  'TSParenthesizedType',
  'TSTypeOperator',
  'TSInterfaceBody',
]);

function openTypeKinds(node) {
  if (!node) {
    return [];
  }
  if (node.type === 'TSStringKeyword' || node.type === 'TSNumberKeyword') {
    return [node.type];
  }
  if (node.type === 'TSUnionType' || node.type === 'TSIntersectionType') {
    return (node.types ?? []).flatMap(openTypeKinds);
  }
  if (node.type === 'TSParenthesizedType') {
    return openTypeKinds(node.typeAnnotation);
  }
  return [];
}

function isOptionTypeMember(member) {
  let current = member.parent;
  while (current && typeWrappers.has(current.type)) {
    current = current.parent;
  }
  return (
    (current?.type === 'TSTypeAliasDeclaration' || current?.type === 'TSInterfaceDeclaration') &&
    /(?:Options|Props)$/u.test(current.id?.name ?? '')
  );
}

const closedVariants = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      open: '`{{name}}` accepts any `string`. List the allowed values as a closed literal union.',
    },
  },
  create(context) {
    const filename = (context.filename ?? context.getFilename()).replaceAll('\\', '/');
    if (
      isTestFile(filename) ||
      !/(?:^|\/)packages\/design-system\/ui\/options(?:\.ts|\/.*\.ts)$/u.test(filename)
    ) {
      return {};
    }
    return {
      TSPropertySignature(node) {
        const name = node.key?.type === 'Identifier' ? node.key.name : staticText(node.key);
        if ((name !== 'variant' && name !== 'size') || !isOptionTypeMember(node)) {
          return;
        }
        const kinds = openTypeKinds(node.typeAnnotation?.typeAnnotation);
        if (kinds.includes('TSStringKeyword') && !kinds.includes('TSNumberKeyword')) {
          context.report({ node, messageId: 'open', data: { name } });
        }
      },
    };
  },
};

const reachInVariant = /^\[&[^\]]*\]$/u;

const noReachInSelectors = {
  meta: {
    type: 'problem',
    schema: [
      {
        type: 'object',
        properties: { allow: { type: 'array', items: { type: 'string' } } },
        additionalProperties: false,
      },
    ],
    messages: {
      reachIn:
        '`{{token}}` reaches inside a component with an arbitrary selector. Add a prop or variant on the component instead.',
    },
  },
  create(context) {
    const filename = (context.filename ?? context.getFilename()).replaceAll('\\', '/');
    const allow = context.options[0]?.allow ?? [];
    if (
      isTestFile(filename) ||
      isGallery(filename) ||
      /(?:^|\/)packages\/design-system\//u.test(filename) ||
      allow.some((entry) => filename === entry || filename.endsWith(`/${entry}`))
    ) {
      return {};
    }
    return classVisitors(({ node, text }) => {
      for (const token of text.split(/\s+/u).filter(Boolean)) {
        if (splitClass(token).variants.some((variant) => reachInVariant.test(variant))) {
          context.report({ node, messageId: 'reachIn', data: { token } });
        }
      }
    });
  },
};

const interactionStyle =
  /:(?:hover|active|focus(?:-visible|-within)?)(?![\w-])|^(?:selected|presetOn)$/u;
const isProduct = (filename) => /(?:^|\/)(?:apps|features)\//u.test(filename);
const filenameOf = (context) => (context.filename ?? context.getFilename()).replaceAll('\\', '/');

const noFontWeightShift = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      weight:
        'Use a stable font weight and change the color or background for this state, so the text keeps its dimensions during interaction.',
    },
  },
  create(context) {
    const file = filenameOf(context);
    if (
      isTestFile(file) ||
      isGallery(file) ||
      (!isProduct(file) && !/(?:^|\/)packages\/design-system\/ui\/styles\//u.test(file))
    ) {
      return {};
    }
    return {
      Property(node) {
        if (keyOf(node) !== 'fontWeight') {
          return;
        }
        const value = unwrap(node.value);
        const conditional =
          value?.type === 'ObjectExpression' &&
          value.properties.some((property) => interactionStyle.test(keyOf(property) ?? ''));
        for (let current = node; current.parent; current = current.parent) {
          const { parent } = current;
          if (interactionStyle.test(keyOf(parent) ?? '')) {
            context.report({ node, messageId: 'weight' });
            return;
          }
        }
        if (conditional) {
          context.report({ node, messageId: 'weight' });
        }
      },
    };
  },
};

const templateDuplicate =
  /(?:^|\/)(?:ix-[^/]+|text-area|menu|sonner|gooey-dropdown)(?:\/|\.[cm]?[jt]sx?$|$)/u;

const noTemplateDuplicates = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      duplicate:
        'Use the corresponding design system component, so product views share the same behavior, states and theme.',
    },
  },
  create(context) {
    const file = filenameOf(context);
    if (!isProduct(file) || isTestFile(file) || isGallery(file)) {
      return {};
    }
    const check = (source) => {
      if (templateDuplicate.test(staticText(source) ?? '')) {
        context.report({ node: source, messageId: 'duplicate' });
      }
    };
    return {
      ImportDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
    };
  },
};

export default {
  meta: { name: 'repo-craft' },
  rules: {
    'reduced-motion-scroll': reducedMotionScroll,
    'no-press-when-disabled': noPressWhenDisabled,
    'prefer-dvh': preferDvh,
    'prefer-size-shorthand': preferSizeShorthand,
    'reveal-on-focus': revealOnFocus,
    'no-low-level-font-settings': noLowLevelFontSettings,
    'closed-variants': closedVariants,
    'no-reach-in-selectors': noReachInSelectors,
    'no-font-weight-shift': noFontWeightShift,
    'no-template-duplicates': noTemplateDuplicates,
  },
};
