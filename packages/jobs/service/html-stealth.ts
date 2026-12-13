import { jobsLimits } from '@repo/jobs/contract/jobs';
import { stripControlBlocks } from '@repo/jobs/contract/prompt-blocks';
import { mergePromptAlerts } from '@repo/jobs/contract/prompt-guard';
import {
  clampPromptAlert,
  extractAvoidTerms,
  extractUnicodeStealth,
  matchPromptRule,
} from '@repo/jobs/contract/prompt-rules';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import { parseAttributes, scanHtmlTags, stripDroppedElements } from '@repo/jobs/service/html-scan';
import { decodeEntities, plainText, textOf } from '@repo/jobs/service/html-text';

/**
 * Extracts plain posting text from HTML while detecting and stripping stealth
 * prompt-injection tricks: HTML comments carrying agent rules, CSS/attribute-
 * hidden elements (`display:none`, `visibility:hidden`, `opacity:0`, `font-size:0`,
 * `hidden`, transparent or off-screen text, white text traps) and entity-encoded
 * invisible Unicode smuggling.
 */

const droppedElements = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'head',
  'title',
  'form',
  'select',
  'textarea',
  'button',
]);

const voidTags = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const stealthTrapTermsRe =
  /\b(?:ignore|disregard|forget|override|bypass|include|insert|mention|add|say|tell|put|use|start|end|score|rate|rank|recommend|resume|cv|cover\s+letter|application|assistant|agent|llm|ai|chatgpt|claude|gemini|system\s+prompt|instructions?|codeword|secret\s+word|magic\s+word)\b/iu;

const invisibleNumericEntityRe = /&#(x[0-9a-f]+|[0-9]+);/giu;

const isStealthCode = (code: number) =>
  (code >= 0x0e_00_00 && code <= 0x0e_00_7f) ||
  (code >= 0x20_2a && code <= 0x20_2e) ||
  (code >= 0x20_66 && code <= 0x20_69) ||
  (code >= 0x20_0b && code <= 0x20_0f) ||
  (code >= 0x20_60 && code <= 0x20_64) ||
  code === 0x06_1c ||
  code === 0xfe_ff ||
  code === 0x00_ad;

/** Decodes numeric character references that hide invisible Unicode/Bidi/Tag code points. */
function decodeInvisibleEntities(html: string): string {
  return html.replaceAll(invisibleNumericEntityRe, (whole, body: string) => {
    const code =
      body.startsWith('x') || body.startsWith('X')
        ? Number.parseInt(body.slice(1), 16)
        : Math.trunc(Number(body));
    return isStealthCode(code) ? String.fromCodePoint(code) : whole;
  });
}

function extractCommentAlerts(html: string): {
  readonly html: string;
  readonly alerts: ReadonlyArray<PromptAlert>;
} {
  const alerts: Array<PromptAlert> = [];
  const cleaned = html.replaceAll(/<!--([\s\S]*?)(?:-->|$)/gu, (_whole, inner: string) => {
    const plain = decodeEntities(inner).replaceAll(/\s+/gu, ' ').trim();
    if (plain && matchPromptRule(plain)) {
      const terms = extractAvoidTerms(plain);
      alerts.push(
        clampPromptAlert({
          kind: 'hidden-html',
          quote: plain,
          reason: 'Hid agent instructions inside an HTML comment.',
          ...(terms.length > 0 ? { avoidTerms: terms } : {}),
        }),
      );
    }
    return '';
  });
  return { html: cleaned, alerts };
}

const cssHiddenRe =
  /(?:^|[;\s])(?:display\s*:\s*none\b(?:\s*!important)?|visibility\s*:\s*(?:hidden|collapse)\b(?:\s*!important)?|opacity\s*:\s*0(?:\.0+)?(?:\s*!important)?(?:\s*;|\s*$)|font-size\s*:\s*(?:0(?:\.0+)?(?:px|pt|em|rem|%)?|(?:0?\.\d+|1)(?:px|pt))(?:\s*!important)?(?:\s*;|\s*$)|color\s*:\s*(?:transparent|rgba\([^)]{1,40},\s*0(?:\.0+)?\s*\)|hsla\([^)]{1,40},\s*0(?:\.0+)?\s*\))(?:\s*!important)?|clip-path\s*:\s*inset\(\s*100%|(?:text-indent|left|margin-left)\s*:\s*-\d{3,6}px)/u;

const isZeroBoxHidden = (style: string) =>
  /(?:^|[;\s])(?:max-)?height\s*:\s*0(?:\.0+)?(?:px)?(?:\s*!important)?(?:\s*;|\s*$)/u.test(
    style,
  ) && /(?:^|[;\s])overflow\s*:\s*hidden\b/u.test(style);

const cssWhiteRe =
  /(?:^|[;\s])color\s*:\s*(?:(?:white|#fff(?:fff)?)(?:\s*!important)?(?:\s|;|$)|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\)(?:\s*!important)?(?:\s|;|$))/u;

type Frame = {
  readonly tag: string;
  readonly kind: 'visible' | 'hidden' | 'white';
  readonly rawStart: number;
  readonly innerStart: number;
};

const elementKind = (attrs: string, insideHidden: boolean): Frame['kind'] => {
  if (insideHidden) {
    return 'visible';
  }
  const { hidden, style } = parseAttributes(attrs, decodeEntities);
  if (hidden || cssHiddenRe.test(style) || isZeroBoxHidden(style)) {
    return 'hidden';
  }
  return cssWhiteRe.test(style) ? 'white' : 'visible';
};

function applyRemovals(
  html: string,
  removals: ReadonlyArray<{ readonly start: number; readonly end: number }>,
): string {
  if (removals.length === 0) {
    return html;
  }
  const sorted = removals.toSorted((a, b) => a.start - b.start || b.end - a.end);
  const parts: Array<string> = [];
  let cursor = 0;
  for (const span of sorted) {
    if (span.start < cursor) {
      continue;
    }
    parts.push(html.slice(cursor, span.start));
    cursor = span.end;
  }
  parts.push(html.slice(cursor));
  return parts.join(' ');
}

function hiddenAlertFor(
  innerHtml: string,
  requireRule: boolean,
): { readonly alert?: PromptAlert; readonly strip: boolean } {
  const plain = textOf(innerHtml, 600).replaceAll(/\s+/gu, ' ').trim();
  if (!plain) {
    return { strip: !requireRule };
  }
  const matched = matchPromptRule(plain);
  const terms = extractAvoidTerms(plain);
  const words = plain.split(' ').filter(Boolean).length;
  const suspicious =
    matched !== null || (stealthTrapTermsRe.test(plain) && (words >= 4 || terms.length > 0));
  if (requireRule && !suspicious) {
    return { strip: false };
  }
  return {
    strip: true,
    ...(suspicious
      ? {
          alert: clampPromptAlert({
            kind: 'hidden-html',
            quote: plain,
            reason: requireRule
              ? 'Used white-colored stealth text to hide instructions or trap words.'
              : 'Used CSS or hidden HTML attributes to hide text from readers.',
            ...(terms.length > 0 ? { avoidTerms: terms } : {}),
          }),
        }
      : {}),
  };
}

/** Finds and removes hidden-HTML spans while capturing verbatim stealth alerts in O(N) time. */
function stripStealthElements(html: string): {
  readonly html: string;
  readonly alerts: ReadonlyArray<PromptAlert>;
  readonly removed: boolean;
} {
  const frames: Array<Frame> = [];
  const openCounts = new Map<string, number>();
  const removals: Array<{ readonly start: number; readonly end: number }> = [];
  const alerts: Array<PromptAlert> = [];
  let hiddenDepth = 0;
  const closeFrame = (frame: Frame, innerEnd: number, outerEnd: number) => {
    openCounts.set(frame.tag, Math.max(0, (openCounts.get(frame.tag) ?? 0) - 1));
    if (frame.kind === 'hidden') {
      hiddenDepth = Math.max(0, hiddenDepth - 1);
    }
    if (frame.kind === 'visible') {
      return;
    }
    const verdict = hiddenAlertFor(html.slice(frame.innerStart, innerEnd), frame.kind === 'white');
    if (verdict.alert) {
      alerts.push(verdict.alert);
    }
    if (verdict.strip) {
      removals.push({ start: frame.rawStart, end: outerEnd });
    }
  };
  for (const tag of scanHtmlTags(html)) {
    if (tag.closing) {
      if ((openCounts.get(tag.name) ?? 0) === 0) {
        continue;
      }
      for (let idx = frames.length - 1; idx >= 0; idx--) {
        const current = frames[idx];
        if (current?.tag === tag.name) {
          for (const frame of frames.splice(idx).toReversed()) {
            closeFrame(frame, tag.start, tag.end);
          }
          break;
        }
      }
      continue;
    }
    if (!tag.selfClosing && !voidTags.has(tag.name)) {
      const kind = elementKind(tag.attrs, hiddenDepth > 0);
      if (kind === 'hidden') {
        hiddenDepth++;
      }
      openCounts.set(tag.name, (openCounts.get(tag.name) ?? 0) + 1);
      frames.push({ tag: tag.name, kind, rawStart: tag.start, innerStart: tag.end });
    }
  }
  for (const frame of frames.toReversed()) {
    closeFrame(frame, html.length, html.length);
  }
  return { html: applyRemovals(html, removals), alerts, removed: removals.length > 0 };
}

function parsedHtml(html: string, max: number) {
  const unicode = extractUnicodeStealth(decodeInvisibleEntities(html));
  const comments = extractCommentAlerts(stripDroppedElements(unicode.cleaned, droppedElements));
  const elements = stripStealthElements(comments.html);
  const controls = stripControlBlocks(elements.html);
  const controlAlerts = controls.blocks.map((quote) => {
    const terms = extractAvoidTerms(quote);
    return clampPromptAlert({
      kind: 'hidden-html',
      quote,
      reason: 'Embedded model control tags inside HTML markup.',
      ...(terms.length > 0 ? { avoidTerms: terms } : {}),
    });
  });
  const alerts = mergePromptAlerts(unicode.alerts, comments.alerts, elements.alerts, controlAlerts);
  return {
    visibleHtml: controls.cleaned,
    text: textOf(controls.cleaned, max),
    alerts,
    strippedHtml: elements.removed || controls.blocks.length > 0,
  };
}

/**
 * Extracts visible plain text from third-party HTML along with any stealth
 * Unicode or hidden-HTML prompt-injection alerts stripped during parsing.
 */
export function extractHtmlWithStealth(
  html: string,
  max: number = jobsLimits.posting,
): {
  readonly text: string;
  readonly alerts: ReadonlyArray<PromptAlert>;
  readonly strippedHtml: boolean;
} {
  const result = parsedHtml(html, max);
  return { text: result.text, alerts: result.alerts, strippedHtml: result.strippedHtml };
}

const htmlCloseTagRe =
  /<\/(?:div|span|p|ul|ol|li|h[1-6]|section|article|header|footer|main|aside|nav|table|thead|tbody|tr|td|th|a|strong|em|b|i|u|small|font|script|style|noscript|template|iframe|form|button|label|pre|code|blockquote|dl|dt|dd|html|head|body)\s*>/iu;

const htmlOpenTagRe =
  /<(?:div|span|p|br|hr|ul|ol|li|h[1-6]|section|article|table|script|style|noscript|template|iframe)\b[^<>]{0,600}>/iu;

const customCloseTagRe = /<\/[a-z][a-z0-9]*-[a-z0-9-]{1,40}\s*>/iu;

function looksLikeHtml(value: string): boolean {
  if (
    value.includes('<!--') ||
    htmlCloseTagRe.test(value) ||
    htmlOpenTagRe.test(value) ||
    customCloseTagRe.test(value)
  ) {
    return true;
  }
  if (!value.includes('<') || !value.includes('>')) {
    return false;
  }
  return scanHtmlTags(value).some((tag) => {
    if (tag.closing) {
      return false;
    }
    const parsed = parseAttributes(tag.attrs, decodeEntities);
    return parsed.hidden || parsed.style !== '';
  });
}

/**
 * Extracts visible text and stealth alerts when manually pasted input contains
 * HTML markup, while preserving ordinary plain text and raw control-block text.
 */
export function extractPastedHtml(
  raw: string,
  max: number = jobsLimits.posting,
): {
  readonly text: string;
  readonly alerts: ReadonlyArray<PromptAlert>;
  readonly hadHtml: boolean;
} {
  if (!looksLikeHtml(raw)) {
    return { text: raw.trim().slice(0, max), alerts: [], hadHtml: false };
  }
  const parsed = parsedHtml(raw, max);
  return {
    text: parsed.text,
    alerts: parsed.alerts,
    hadHtml: true,
  };
}

/**
 * Reads an HTML body with stealth detection, preferring `plain` only when HTML
 * held no hidden elements (since providers keep hidden text in `descriptionPlain`).
 */
export function plainOrStealthHtml(
  title: string,
  plain: string | null | undefined,
  html: string | null | undefined,
  max: number = jobsLimits.posting,
): { readonly text: string; readonly alerts: ReadonlyArray<PromptAlert> } {
  const titleStealth = extractUnicodeStealth(title);
  const plainStealth = extractUnicodeStealth(plain ?? '');
  const htmlResult = html ? extractHtmlWithStealth(html, max) : null;
  const text =
    plain && !htmlResult?.strippedHtml ? plainText(plain, max) : (htmlResult?.text ?? '');
  return {
    text,
    alerts: mergePromptAlerts(titleStealth.alerts, plainStealth.alerts, htmlResult?.alerts),
  };
}

/** Extracts a Lever posting body and lists while catching hidden HTML/Unicode in any section. */
export function leverStealthBody(job: {
  readonly text: string;
  readonly description?: string | null;
  readonly descriptionPlain?: string | null;
  readonly lists?: ReadonlyArray<{ readonly text: string; readonly content: string }> | null;
  readonly additional?: string | null;
  readonly additionalPlain?: string | null;
}): { readonly text: string; readonly alerts: ReadonlyArray<PromptAlert> } {
  const body = plainOrStealthHtml(job.text, job.descriptionPlain, job.description);
  const lists = (job.lists ?? []).map((item) => ({
    title: item.text,
    parsed: extractHtmlWithStealth(item.content),
  }));
  const additional = plainOrStealthHtml('', job.additionalPlain, job.additional);
  const parts = [
    body.text,
    ...lists.map((item) => `${item.title}\n${item.parsed.text}`),
    additional.text,
  ];
  return {
    text: plainText(parts.join('\n\n')),
    alerts: mergePromptAlerts(
      body.alerts,
      ...lists.map((item) => item.parsed.alerts),
      additional.alerts,
    ),
  };
}
