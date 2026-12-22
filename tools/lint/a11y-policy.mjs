/**
 * Accessibility rules for Effect UI chains (`h.tag.attr(...).children(...)` and
 * `Component(h, { ... })`). See docs/contributing/setup/lint-rules.md#accessibility.
 */
import {
  disabledGuard,
  findFocusableDescendant,
  guardsOverlap,
  interactiveAriaPair,
  isBlankBranch,
  isDefinedValue,
  isFocusableChain,
  isInChildrenArg,
  isInertChain,
  isPreventOnlyPasteHandler,
  isWrappedByKitPart,
  normalizeCopy,
} from './a11y-helpers.mjs';
import {
  isOutermostChainCall,
  isTestFile,
  propVal,
  staticText,
  walkChain,
} from './effect-ui-ast.mjs';

function createRule(messages, checkChain) {
  return {
    meta: { type: 'problem', schema: [], messages },
    create(context) {
      const filename = (context.filename ?? context.getFilename()).replaceAll('\\', '/');
      if (isTestFile(filename)) {
        return {};
      }
      return {
        CallExpression(node) {
          if (isOutermostChainCall(node)) {
            checkChain(walkChain(node), context);
          }
        },
      };
    },
  };
}

const ariaLabelNeedsRole = createRule(
  {
    missing:
      '`h.{{tag}}` has `{{attr}}` with no `role`. Generic containers do not expose accessible names reliably; add an explicit semantic `role` or use a semantic element.',
  },
  (chain, context) => {
    if (
      (chain.rootTag !== 'div' && chain.rootTag !== 'span') ||
      chain.hasSpread ||
      chain.attrs.has('role') ||
      isWrappedByKitPart(chain.outer)
    ) {
      return;
    }
    let attr = null;
    if (chain.attrs.has('aria-label')) {
      attr = 'aria-label';
    } else if (chain.attrs.has('aria-labelledby')) {
      attr = 'aria-labelledby';
    }
    if (attr && isDefinedValue(chain.attrs.get(attr))) {
      context.report({
        node: chain.root,
        messageId: 'missing',
        data: { tag: chain.rootTag, attr },
      });
    }
  },
);

const dialogNeedsName = createRule(
  {
    missing:
      'Dialog has no accessible name. Add `aria-label`, `aria-labelledby`, or `accessibilityLabel` so screen readers announce what opened.',
  },
  (chain, context) => {
    const role = staticText(chain.attrs.get('role'));
    const isDialog = chain.rootTag === 'dialog' || role === 'dialog' || role === 'alertdialog';
    if (!isDialog || chain.hasSpread || isWrappedByKitPart(chain.outer)) {
      return;
    }
    const named = [
      'aria-label',
      'aria-labelledby',
      'accessibilityLabel',
      'accessibilityLabelledBy',
    ].some((key) => chain.attrs.has(key) && isDefinedValue(chain.attrs.get(key)));
    if (!named) {
      context.report({ node: chain.root, messageId: 'missing' });
    }
  },
);

const noDoubleDisabled = createRule(
  {
    duplicate:
      'Control sets both `disabled` and `aria-disabled` for the same condition. Use one disabled attribute; native `disabled` already exposes the state.',
  },
  (chain, context) => {
    const disabledVal = chain.attrs.get('disabled');
    const ariaVal = chain.attrs.get('aria-disabled');
    if (!disabledVal || !ariaVal) {
      return;
    }
    const dGuard = disabledGuard(disabledVal, context.sourceCode);
    const aGuard = disabledGuard(ariaVal, context.sourceCode);
    if (guardsOverlap(dGuard, aGuard, context.sourceCode)) {
      context.report({ node: ariaVal, messageId: 'duplicate' });
    }
  },
);

const isNativeOrSystem = (file) =>
  /(?:^|\/)native\//u.test(file) ||
  /\.(?:native|ios|android)\./u.test(file) ||
  /(?:^|\/)packages\/design-system\//u.test(file);

const stableLiveRegion = createRule(
  {
    unstable:
      'Polite live region is mounted conditionally, so screen readers can miss updates when it appears. Keep it mounted and swap its text (with `sr-only` when empty).',
  },
  (chain, context) => {
    const filename = (context.filename ?? context.getFilename()).replaceAll('\\', '/');
    if (isNativeOrSystem(filename)) {
      return;
    }
    const role = staticText(chain.attrs.get('role'));
    const ariaLive = staticText(chain.attrs.get('aria-live'));
    const stackLive =
      chain.rootComp === 'Stack' ? staticText(propVal(chain.rootOpts, 'live')) : null;
    if (role !== 'status' && ariaLive !== 'polite' && stackLive !== 'polite') {
      return;
    }
    const { parent } = chain.outer;
    const conditional =
      (parent?.type === 'ConditionalExpression' &&
        ((parent.consequent === chain.outer && isBlankBranch(parent.alternate)) ||
          (parent.alternate === chain.outer && isBlankBranch(parent.consequent)))) ||
      (parent?.type === 'LogicalExpression' &&
        parent.operator === '&&' &&
        parent.right === chain.outer);
    if (conditional && isInChildrenArg(parent)) {
      context.report({ node: chain.outer, messageId: 'unstable' });
    }
  },
);

const noHiddenLiveRegion = createRule(
  {
    hidden:
      'Live region uses `{{token}}`, which hides it from assistive technology too. Use `sr-only` to keep announcements active.',
  },
  (chain, context) => {
    const role = staticText(chain.attrs.get('role'));
    const ariaLive = staticText(chain.attrs.get('aria-live'));
    const stackLive =
      chain.rootComp === 'Stack' ? staticText(propVal(chain.rootOpts, 'live')) : null;
    const isLive =
      role === 'status' ||
      role === 'alert' ||
      (ariaLive !== null && ariaLive !== 'off') ||
      stackLive === 'polite' ||
      stackLive === 'alert';
    if (!isLive) {
      return;
    }
    for (const { node, text } of chain.classes) {
      for (const token of text.split(/\s+/u).filter(Boolean)) {
        if (token === 'hidden' || token === 'invisible') {
          context.report({ node, messageId: 'hidden', data: { token } });
        }
      }
    }
  },
);

const noHiddenFocusable = createRule(
  {
    focusable:
      'Focusable control sits inside `aria-hidden="true"`, so keyboard users can Tab to hidden content. Add `disabled`, `inert`, or `tabindex="-1"`, or remove `aria-hidden`.',
  },
  (chain, context) => {
    if (staticText(chain.attrs.get('aria-hidden')) !== 'true' || isInertChain(chain)) {
      return;
    }
    if (isFocusableChain(chain)) {
      context.report({ node: chain.outer, messageId: 'focusable' });
      return;
    }
    for (const child of chain.childrenArgs) {
      const target = findFocusableDescendant(child);
      if (target) {
        context.report({ node: target, messageId: 'focusable' });
      }
    }
  },
);

const codeFieldHint =
  /\b(?:otp|one[-_ ]?time|verification|pin|passcode|zip|postal|postcode|phone|tel|card|cvv|cvc|ssn|ein|routing)\b/iu;
const codeHintKeys = [
  'name',
  'id',
  'placeholder',
  'autocomplete',
  'autoComplete',
  'aria-label',
  'label',
];

const noNumberInputForCodes = createRule(
  {
    code: '`type="number"` drops leading zeros and scrolls values on wheel. Use `type="text"` with `inputmode="numeric"` for codes, phones, cards, or postal fields.',
  },
  (chain, context) => {
    if (
      chain.rootTag !== 'input' &&
      !['Input', 'TextField', 'NumberInput'].includes(chain.rootComp ?? '')
    ) {
      return;
    }
    const type = staticText(chain.attrs.get('type')) ?? staticText(propVal(chain.rootOpts, 'type'));
    if (type !== 'number') {
      return;
    }
    const hints = codeHintKeys.flatMap((key) => {
      const value = staticText(chain.attrs.get(key)) ?? staticText(propVal(chain.rootOpts, key));
      return value ? [value] : [];
    });
    if (hints.some((value) => codeFieldHint.test(value))) {
      context.report({ node: chain.root, messageId: 'code' });
    }
  },
);

const noPasteBlock = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      blocked:
        'Blocking `paste` breaks password managers and OTP entry. Read `clipboardData` if formatting input, or allow paste.',
    },
  },
  create(context) {
    const filename = (context.filename ?? context.getFilename()).replaceAll('\\', '/');
    if (isTestFile(filename)) {
      return {};
    }
    return {
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type !== 'MemberExpression' ||
          callee.computed ||
          !['on', 'addEventListener'].includes(callee.property.name) ||
          staticText(node.arguments[0]) !== 'paste'
        ) {
          return;
        }
        const handler = node.arguments[1];
        if (isPreventOnlyPasteHandler(handler)) {
          context.report({ node: handler, messageId: 'blocked' });
        }
      },
    };
  },
};

const noRedundantAriaLabel = createRule(
  {
    redundant:
      '`aria-label` repeats the visible text "{{text}}". Remove it so assistive technology speaks the visible label once.',
  },
  (chain, context) => {
    const pair = interactiveAriaPair(chain);
    if (pair && normalizeCopy(pair.aria) === pair.visible) {
      context.report({ node: pair.ariaNode, messageId: 'redundant', data: { text: pair.aria } });
    }
  },
);

const labelInName = createRule(
  {
    mismatch:
      '`aria-label` ("{{aria}}") omits the visible text "{{visible}}", which breaks voice-control commands. Include the visible label at the start of `aria-label`.',
  },
  (chain, context) => {
    const pair = interactiveAriaPair(chain);
    if (pair && pair.visible.length >= 2 && !normalizeCopy(pair.aria).includes(pair.visible)) {
      context.report({
        node: pair.ariaNode,
        messageId: 'mismatch',
        data: { aria: pair.aria, visible: pair.visible },
      });
    }
  },
);

export default {
  meta: { name: 'repo-a11y' },
  rules: {
    'aria-label-needs-role': ariaLabelNeedsRole,
    'dialog-needs-name': dialogNeedsName,
    'no-double-disabled': noDoubleDisabled,
    'stable-live-region': stableLiveRegion,
    'no-hidden-live-region': noHiddenLiveRegion,
    'no-hidden-focusable': noHiddenFocusable,
    'no-number-input-for-codes': noNumberInputForCodes,
    'no-paste-block': noPasteBlock,
    'no-redundant-aria-label': noRedundantAriaLabel,
    'label-in-name': labelInName,
  },
};
